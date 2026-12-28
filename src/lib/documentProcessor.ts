import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import mammoth from 'mammoth';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export interface UploadConfig {
  hostingProfile: 'vercel' | 'netlify' | 'server';
  maxUploadMb: number;
  maxBinaryMb: number;
  maxJsonBodyMb: number;
  chunkCharSize: number;
  maxSourceChars: number;
  supportedFormats: string[];
}

export interface UploadProgress {
  stage: 'validating' | 'reading' | 'compressing' | 'extracting' | 'ocr' | 'chunking' | 'uploading' | 'analyzing' | 'done';
  percent: number;
  message: string;
}

export interface ProcessedStudyFile {
  title: string;
  content: string;
  sourceType: 'pdf' | 'docx' | 'image' | 'audio' | 'text';
  fileName: string;
  pageCount?: number;
  chunkCount: number;
  chunks: string[];
  originalBytes: number;
  processedBytes: number;
  compressedFromBytes?: number;
  warning?: string;
}

export interface CompressedImageResult {
  dataUrl: string;
  base64Data: string;
  mimeType: string;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
  wasCompressed: boolean;
}

export interface AnalyzedDocumentResult {
  title: string;
  extractedExcerpt: string;
  summary: string;
  keyPoints: string[];
  questions: Array<{ question: string; answer: string; explanation: string }>;
  pageCount?: number;
  chunkCount?: number;
  processedChars?: number;
}

const DEFAULT_UPLOAD_CONFIG: UploadConfig = {
  hostingProfile: 'server',
  maxUploadMb: 50,
  maxBinaryMb: 2.8,
  maxJsonBodyMb: 4,
  chunkCharSize: 12_000,
  maxSourceChars: 120_000,
  supportedFormats: ['pdf', 'docx', 'txt', 'md', 'csv', 'jpg', 'jpeg', 'png', 'webp', 'mp3', 'wav', 'm4a', 'webm', 'ogg'],
};

let cachedConfig: UploadConfig | null = null;
let configPromise: Promise<UploadConfig> | null = null;

export async function getUploadConfig(forceRefresh = false): Promise<UploadConfig> {
  if (cachedConfig && !forceRefresh) return cachedConfig;
  if (configPromise && !forceRefresh) return configPromise;
  configPromise = fetch('/api/config/upload')
    .then(async (res) => {
      if (!res.ok) throw new Error('Config fetch failed');
      const data = await res.json();
      const cfg: UploadConfig = {
        hostingProfile: data.hostingProfile === 'vercel' || data.hostingProfile === 'netlify' ? data.hostingProfile : 'server',
        maxUploadMb: Number(data.maxUploadMb) || DEFAULT_UPLOAD_CONFIG.maxUploadMb,
        maxBinaryMb: Number(data.maxBinaryMb) || DEFAULT_UPLOAD_CONFIG.maxBinaryMb,
        maxJsonBodyMb: Number(data.maxJsonBodyMb) || DEFAULT_UPLOAD_CONFIG.maxJsonBodyMb,
        chunkCharSize: Number(data.chunkCharSize) || DEFAULT_UPLOAD_CONFIG.chunkCharSize,
        maxSourceChars: Number(data.maxSourceChars) || DEFAULT_UPLOAD_CONFIG.maxSourceChars,
        supportedFormats: Array.isArray(data.supportedFormats) ? data.supportedFormats : DEFAULT_UPLOAD_CONFIG.supportedFormats,
      };
      cachedConfig = cfg;
      return cfg;
    })
    .catch(() => DEFAULT_UPLOAD_CONFIG)
    .finally(() => {
      configPromise = null;
    });
  return configPromise;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function splitIntoOrderedChunks(text: string, chunkSize = 12_000): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= chunkSize) return [clean];

  const chunks: string[] = [];
  let cursor = 0;

  while (cursor < clean.length) {
    let end = Math.min(clean.length, cursor + chunkSize);
    if (end < clean.length) {
      // Prefer breaking cleanly before a [Page N] marker or paragraph break
      const pageBreak = clean.lastIndexOf('\n[Page ', end);
      const paraBreak = clean.lastIndexOf('\n\n', end);
      const lineBreak = clean.lastIndexOf('\n', end);
      const minAcceptable = cursor + Math.floor(chunkSize * 0.55);

      if (pageBreak >= minAcceptable) end = pageBreak;
      else if (paraBreak >= minAcceptable) end = paraBreak;
      else if (lineBreak >= minAcceptable) end = lineBreak;
    }
    const piece = clean.slice(cursor, end).trim();
    if (piece) chunks.push(piece);
    cursor = end;
  }

  return chunks;
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file data.'));
    reader.readAsDataURL(blob);
  });
}

function estimateBase64Bytes(dataUrl: string): number {
  const b64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image file.'));
    img.src = src;
  });
}

export async function compressImageFile(
  file: File,
  targetMaxBytes?: number,
  onProgress?: (p: UploadProgress) => void
): Promise<CompressedImageResult> {
  const config = await getUploadConfig();
  const maxAllowedBytes = targetMaxBytes ?? Math.floor(config.maxBinaryMb * 1024 * 1024 * 0.9);
  const originalDataUrl = await readBlobAsDataUrl(file);
  const originalBytes = file.size || estimateBase64Bytes(originalDataUrl);

  // Small clean images can pass straight through if already well under target
  const supportedDirect = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type);
  if (supportedDirect && originalBytes <= Math.min(maxAllowedBytes, 1.2 * 1024 * 1024)) {
    const base64Data = originalDataUrl.includes(',') ? originalDataUrl.split(',')[1] : originalDataUrl;
    return {
      dataUrl: originalDataUrl,
      base64Data,
      mimeType: file.type,
      originalBytes,
      compressedBytes: originalBytes,
      width: 0,
      height: 0,
      wasCompressed: false,
    };
  }

  onProgress?.({
    stage: 'compressing',
    percent: 25,
    message: `Compressing image (${formatBytes(originalBytes)}) for fast OCR...`,
  });

  const img = await loadImageElement(originalDataUrl);
  const maxDimensionSteps = [2200, 1800, 1440, 1152, 900];
  const qualitySteps = [0.85, 0.72, 0.6, 0.48];

  let bestUrl = originalDataUrl;
  let bestBytes = originalBytes;
  let bestWidth = img.naturalWidth;
  let bestHeight = img.naturalHeight;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image compression is not available in this browser.');
  }

  for (const maxDim of maxDimensionSteps) {
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
    canvas.width = width;
    canvas.height = height;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    for (const quality of qualitySteps) {
      const candidate = canvas.toDataURL('image/jpeg', quality);
      const bytes = estimateBase64Bytes(candidate);
      bestUrl = candidate;
      bestBytes = bytes;
      bestWidth = width;
      bestHeight = height;
      if (bytes <= maxAllowedBytes) {
        const base64Data = candidate.includes(',') ? candidate.split(',')[1] : candidate;
        return {
          dataUrl: candidate,
          base64Data,
          mimeType: 'image/jpeg',
          originalBytes,
          compressedBytes: bytes,
          width,
          height,
          wasCompressed: true,
        };
      }
    }
  }

  if (bestBytes > maxAllowedBytes) {
    throw new Error(
      `Even after compression, this image is ${formatBytes(bestBytes)} (limit ${formatBytes(maxAllowedBytes)}). Crop the photo into smaller sections or type the notes manually.`
    );
  }

  const base64Data = bestUrl.includes(',') ? bestUrl.split(',')[1] : bestUrl;
  return {
    dataUrl: bestUrl,
    base64Data,
    mimeType: 'image/jpeg',
    originalBytes,
    compressedBytes: bestBytes,
    width: bestWidth,
    height: bestHeight,
    wasCompressed: true,
  };
}

async function ocrCanvasDataUrl(dataUrl: string, title: string, language: string): Promise<string> {
  const res = await fetch('/api/notebook/extract-source', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      kind: 'image',
      title,
      base64Data: dataUrl,
      mimeType: 'image/jpeg',
      language,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Could not OCR scanned page.');
  }
  return String(data.content || '').trim();
}

export async function extractPdfWithPages(
  file: File,
  language = 'en',
  onProgress?: (p: UploadProgress) => void
): Promise<{ text: string; pageCount: number; scannedPagesOcred: number; warning?: string }> {
  onProgress?.({ stage: 'reading', percent: 8, message: `Opening PDF (${formatBytes(file.size)})...` });
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: buffer });
  const pdf = await loadingTask.promise;
  const pageCount = pdf.numPages;

  const pageSections: string[] = [];
  let scannedPagesOcred = 0;
  let skippedScannedPages = 0;
  const MAX_AUTO_OCR_PAGES = 20;

  for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
    const pct = Math.min(82, 10 + Math.round((pageNum / pageCount) * 70));
    onProgress?.({
      stage: 'extracting',
      percent: pct,
      message: `Extracting text from page ${pageNum} of ${pageCount}...`,
    });

    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();

    // Group items into visual lines by Y-coordinate to preserve headings & reading order
    const lines: Array<{ y: number; items: Array<{ x: number; str: string }> }> = [];
    for (const rawItem of content.items) {
      if (!('str' in rawItem) || !rawItem.str) continue;
      const transform = Array.isArray(rawItem.transform) ? rawItem.transform : [1, 0, 0, 1, 0, 0];
      const x = Number(transform[4]) || 0;
      const y = Number(transform[5]) || 0;
      const existingLine = lines.find((line) => Math.abs(line.y - y) < 4);
      if (existingLine) {
        existingLine.items.push({ x, str: rawItem.str });
      } else {
        lines.push({ y, items: [{ x, str: rawItem.str }] });
      }
    }

    lines.sort((a, b) => b.y - a.y);
    let pageText = lines
      .map((line) =>
        line.items
          .sort((a, b) => a.x - b.x)
          .map((it) => it.str)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim()
      )
      .filter(Boolean)
      .join('\n')
      .trim();

    // Scanned / image-only page fallback -> render compressed JPEG & OCR
    if (pageText.length < 25) {
      if (scannedPagesOcred < MAX_AUTO_OCR_PAGES) {
        onProgress?.({
          stage: 'ocr',
          percent: pct,
          message: `Scanned page ${pageNum}/${pageCount} detected — running OCR...`,
        });
        try {
          const baseViewport = page.getViewport({ scale: 1 });
          const targetWidth = Math.min(1600, Math.max(900, baseViewport.width * 1.5));
          const scale = targetWidth / Math.max(1, baseViewport.width);
          const viewport = page.getViewport({ scale });
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(viewport.width));
          canvas.height = Math.max(1, Math.round(viewport.height));
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            await page.render({ canvas, canvasContext: ctx, viewport }).promise;
            const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
            const ocrText = await ocrCanvasDataUrl(dataUrl, `${file.name} (Page ${pageNum})`, language);
            if (ocrText) {
              pageText = ocrText;
              scannedPagesOcred++;
            }
          }
        } catch {
          skippedScannedPages++;
        }
      } else {
        skippedScannedPages++;
      }
    }

    if (pageText) {
      pageSections.push(`[Page ${pageNum}]\n${pageText}`);
    }
  }

  let warning: string | undefined;
  if (skippedScannedPages > 0) {
    warning = `${skippedScannedPages} scanned page(s) could not be OCR'd automatically (limit ${MAX_AUTO_OCR_PAGES} scanned pages per upload). Split the PDF or upload key page images for OCR.`;
  }

  return {
    text: pageSections.join('\n\n').trim(),
    pageCount,
    scannedPagesOcred,
    warning,
  };
}

function htmlToStructuredMarkdown(html: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const lines: string[] = [];

  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = node.textContent?.trim();
      if (txt) lines.push(txt);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const text = el.textContent?.replace(/\s+/g, ' ').trim() || '';

    if (tag === 'h1' && text) {
      lines.push(`\n# ${text}`);
      return;
    }
    if (tag === 'h2' && text) {
      lines.push(`\n## ${text}`);
      return;
    }
    if (tag === 'h3' && text) {
      lines.push(`\n### ${text}`);
      return;
    }
    if ((tag === 'h4' || tag === 'h5' || tag === 'h6') && text) {
      lines.push(`\n#### ${text}`);
      return;
    }
    if (tag === 'li' && text) {
      lines.push(`- ${text}`);
      return;
    }
    if (tag === 'p' && text) {
      lines.push(text);
      return;
    }
    if (tag === 'tr') {
      const cells = Array.from(el.querySelectorAll('th, td'))
        .map((cell) => cell.textContent?.replace(/\s+/g, ' ').trim() || '')
        .filter(Boolean);
      if (cells.length) lines.push(cells.join(' | '));
      return;
    }
    Array.from(el.childNodes).forEach(walk);
  };

  walk(doc.body);
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export async function extractDocxText(
  file: File,
  onProgress?: (p: UploadProgress) => void
): Promise<string> {
  onProgress?.({ stage: 'extracting', percent: 30, message: `Extracting headings & text from ${file.name}...` });
  const arrayBuffer = await file.arrayBuffer();
  try {
    const htmlRes = await mammoth.convertToHtml({ arrayBuffer });
    const structured = htmlToStructuredMarkdown(htmlRes.value || '');
    if (structured.length >= 20) return structured;
  } catch {
    // Fall through to raw text extraction
  }
  const rawRes = await mammoth.extractRawText({ arrayBuffer });
  return String(rawRes.value || '').trim();
}

export async function processStudyFile(
  file: File,
  options: {
    language?: string;
    allowRawCode?: boolean;
    onProgress?: (p: UploadProgress) => void;
  } = {}
): Promise<ProcessedStudyFile> {
  const { language = 'en', allowRawCode = false, onProgress } = options;
  onProgress?.({ stage: 'validating', percent: 3, message: 'Checking server upload capabilities...' });
  const config = await getUploadConfig();
  const maxBytes = config.maxUploadMb * 1024 * 1024;
  const name = file.name || 'uploaded-file';
  const lower = name.toLowerCase();
  const baseTitle = name.replace(/\.[^.]+$/, '').slice(0, 120) || 'Uploaded Document';

  if (file.size > maxBytes) {
    throw new Error(
      `This file is ${formatBytes(file.size)}, which exceeds the current ${config.maxUploadMb} MB processing limit. Alternatives: split the PDF/DOCX into smaller chapter files, export key pages/sections, or paste the text manually.`
    );
  }

  const isText =
    /\.(txt|md|csv)$/i.test(lower) ||
    (allowRawCode && /\.(js|ts|jsx|tsx|py|java|c|cpp|h|html|css|json|sql)$/i.test(lower)) ||
    file.type.startsWith('text/');

  if (isText) {
    onProgress?.({ stage: 'reading', percent: 35, message: `Reading ${name}...` });
    const raw = (await file.text()).trim();
    if (!raw) throw new Error('This file appears to be empty.');
    const capped = raw.slice(0, config.maxSourceChars);
    const chunks = splitIntoOrderedChunks(capped, config.chunkCharSize);
    const warning = raw.length > config.maxSourceChars
      ? `Document text was capped at ${config.maxSourceChars.toLocaleString()} characters for notebook storage. Split very large books by chapter for complete coverage.`
      : undefined;
    onProgress?.({ stage: 'done', percent: 100, message: `Ready (${chunks.length} chunk${chunks.length === 1 ? '' : 's'}).` });
    return {
      title: baseTitle,
      content: capped,
      sourceType: 'text',
      fileName: name,
      chunkCount: chunks.length,
      chunks,
      originalBytes: file.size,
      processedBytes: capped.length,
      warning,
    };
  }

  if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
    const { text, pageCount, warning: scanWarning } = await extractPdfWithPages(file, language, onProgress);
    if (!text || text.length < 15) {
      throw new Error('Could not extract readable text from this PDF. It may be encrypted, blank, or image-only. Try uploading individual page images or pasting the text manually.');
    }
    const capped = text.slice(0, config.maxSourceChars);
    const chunks = splitIntoOrderedChunks(capped, config.chunkCharSize);
    const truncWarning = text.length > config.maxSourceChars
      ? `Extracted ${pageCount} pages, keeping the first ${config.maxSourceChars.toLocaleString()} characters. Split large books by chapter to analyze later chapters separately.`
      : undefined;
    const warning = [scanWarning, truncWarning].filter(Boolean).join(' ') || undefined;
    onProgress?.({ stage: 'done', percent: 100, message: `Extracted ${pageCount} page${pageCount === 1 ? '' : 's'} into ${chunks.length} chunk${chunks.length === 1 ? '' : 's'}.` });
    return {
      title: baseTitle,
      content: capped,
      sourceType: 'pdf',
      fileName: name,
      pageCount,
      chunkCount: chunks.length,
      chunks,
      originalBytes: file.size,
      processedBytes: capped.length,
      warning,
    };
  }

  if (lower.endsWith('.docx') || file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    const text = await extractDocxText(file, onProgress);
    if (!text || text.length < 10) {
      throw new Error('Could not extract readable text from this DOCX file. Ensure it is not password-protected or paste the text manually.');
    }
    const capped = text.slice(0, config.maxSourceChars);
    const chunks = splitIntoOrderedChunks(capped, config.chunkCharSize);
    const warning = text.length > config.maxSourceChars
      ? `DOCX text was capped at ${config.maxSourceChars.toLocaleString()} characters. Split long documents by chapter if needed.`
      : undefined;
    onProgress?.({ stage: 'done', percent: 100, message: `Extracted DOCX into ${chunks.length} chunk${chunks.length === 1 ? '' : 's'}.` });
    return {
      title: baseTitle,
      content: capped,
      sourceType: 'docx',
      fileName: name,
      chunkCount: chunks.length,
      chunks,
      originalBytes: file.size,
      processedBytes: capped.length,
      warning,
    };
  }

  if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(lower)) {
    const compressed = await compressImageFile(file, undefined, onProgress);
    onProgress?.({ stage: 'ocr', percent: 60, message: 'Extracting text from image...' });
    const res = await fetch('/api/ai/extract-image-text', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        base64Data: compressed.dataUrl,
        mimeType: compressed.mimeType,
        fileName: name,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not extract text from this image.');
    const content = String(data.extractedText || '').trim();
    if (!content) {
      throw new Error(data.warning || 'No readable text found in this image. Try a clearer, brighter photo.');
    }
    const chunks = splitIntoOrderedChunks(content, config.chunkCharSize);
    onProgress?.({ stage: 'done', percent: 100, message: 'Image text extracted.' });
    return {
      title: baseTitle,
      content,
      sourceType: 'image',
      fileName: name,
      chunkCount: Math.max(1, chunks.length),
      chunks: chunks.length ? chunks : [content],
      originalBytes: file.size,
      processedBytes: compressed.compressedBytes,
      compressedFromBytes: compressed.wasCompressed ? compressed.originalBytes : undefined,
      warning: data.warning || undefined,
    };
  }

  if (file.type.startsWith('audio/') || /\.(mp3|wav|m4a|webm|ogg|mp4)$/i.test(lower)) {
    const maxAudioBytes = Math.floor(config.maxBinaryMb * 1024 * 1024);
    if (file.size > maxAudioBytes) {
      throw new Error(
        `This audio file is ${formatBytes(file.size)}, which exceeds the ${config.maxBinaryMb} MB inline audio limit on ${config.hostingProfile}. Trim or compress the recording to a smaller MP3/M4A clip, or paste a transcript manually.`
      );
    }
    onProgress?.({ stage: 'uploading', percent: 50, message: `Transcribing ${name}...` });
    const dataUrl = await readBlobAsDataUrl(file);
    const res = await fetch('/api/notebook/extract-source', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'audio',
        title: baseTitle,
        base64Data: dataUrl,
        mimeType: file.type || 'audio/mp3',
        language,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not transcribe this audio file.');
    const content = String(data.content || '').trim();
    const chunks = splitIntoOrderedChunks(content, config.chunkCharSize);
    onProgress?.({ stage: 'done', percent: 100, message: 'Audio transcribed.' });
    return {
      title: data.title || baseTitle,
      content,
      sourceType: 'audio',
      fileName: name,
      chunkCount: Math.max(1, chunks.length),
      chunks: chunks.length ? chunks : [content],
      originalBytes: file.size,
      processedBytes: content.length,
    };
  }

  throw new Error('Unsupported file type. Upload PDF, DOCX, TXT, MD, CSV, Image (JPG/PNG/WebP), or Audio (MP3/WAV/M4A).');
}

export async function analyzeDocumentChunked(
  processed: ProcessedStudyFile,
  options: {
    gradeLevel?: number;
    language?: string;
    onProgress?: (p: UploadProgress) => void;
  } = {}
): Promise<AnalyzedDocumentResult> {
  const { gradeLevel = 8, language = 'en', onProgress } = options;
  const chunks = processed.chunks.length > 0 ? processed.chunks : [processed.content];

  let payloadChunks = chunks;
  if (chunks.length > 1) {
    const chunkSummaries: string[] = [];
    for (let i = 0; i < chunks.length; i++) {
      const pct = Math.round(10 + (i / chunks.length) * 68);
      onProgress?.({
        stage: 'chunking',
        percent: pct,
        message: `Processing chunk ${i + 1} of ${chunks.length}...`,
      });
      const res = await fetch('/api/documents/summarize-chunk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chunkIndex: i,
          totalChunks: chunks.length,
          chunkText: chunks[i],
          fileName: processed.fileName,
          gradeLevel,
          language,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Failed while summarizing chunk ${i + 1} of ${chunks.length}.`);
      }
      const points = Array.isArray(data.keyPoints) ? data.keyPoints.map((pt: string) => `- ${pt}`).join('\n') : '';
      chunkSummaries.push(`### Part ${i + 1}/${chunks.length}\n${data.summary || ''}${points ? `\n${points}` : ''}`);
    }
    payloadChunks = chunkSummaries;
  }

  onProgress?.({
    stage: 'analyzing',
    percent: 85,
    message: chunks.length > 1 ? 'Merging chunk summaries & generating practice questions...' : 'Generating summary & practice questions...',
  });

  const finalRes = await fetch('/api/ai/pdf-analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName: processed.fileName,
      gradeLevel,
      language,
      pageCount: processed.pageCount,
      chunks: payloadChunks,
      extractedText: payloadChunks.length === 1 ? payloadChunks[0] : undefined,
    }),
  });
  const finalData = await finalRes.json().catch(() => ({}));
  if (!finalRes.ok) {
    throw new Error(finalData.error || 'Document analysis failed. Please try again.');
  }
  onProgress?.({ stage: 'done', percent: 100, message: 'Document analysis complete.' });
  return {
    ...finalData,
    pageCount: processed.pageCount ?? finalData.pageCount,
    chunkCount: chunks.length,
    processedChars: processed.content.length,
  };
}
