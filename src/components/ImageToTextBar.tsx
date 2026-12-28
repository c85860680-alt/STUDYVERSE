import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  ImagePlus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { compressImageFile, formatBytes } from '../lib/documentProcessor';
import { CursorClickLoader } from './Brand';

const LAST_OCR_KEY = 'sv_last_ocr_extract';

export interface OcrExtractMeta {
  fileName: string;
  detectedLanguage?: string;
  hasUnclear?: boolean;
  warning?: string;
  originalBytes?: number;
  compressedBytes?: number;
  wasCompressed?: boolean;
  text: string;
}

function saveLastOcr(meta: OcrExtractMeta): void {
  try {
    sessionStorage.setItem(LAST_OCR_KEY, JSON.stringify(meta));
  } catch {
    // ignore sessionStorage quota
  }
}

export function getLastOcr(): OcrExtractMeta | null {
  try {
    const raw = sessionStorage.getItem(LAST_OCR_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OcrExtractMeta;
    return parsed && typeof parsed.text === 'string' && parsed.text.trim() ? parsed : null;
  } catch {
    return null;
  }
}

export function clearLastOcr(): void {
  try {
    sessionStorage.removeItem(LAST_OCR_KEY);
  } catch {
    // ignore
  }
}

const VALID_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

function isSupportedImageFile(file: File): boolean {
  const lower = (file.name || '').toLowerCase();
  return (
    VALID_IMAGE_TYPES.includes((file.type || '').toLowerCase()) ||
    /\.(jpg|jpeg|png|webp)$/i.test(lower)
  );
}

export interface ImageToTextBarProps {
  /** Called immediately after OCR finishes so the parent's Paste Text textarea is auto-filled. */
  onExtractedText: (text: string, meta: OcrExtractMeta) => void;
  /** Called when the user clicks Clear Text. */
  onClearText?: () => void;
  /** Current value of the parent text area (controls showing Clear Text button). */
  currentText?: string;
  /** Optional compact styling for tighter modals or dual-field forms. */
  compact?: boolean;
  /** Optional custom button label. */
  buttonLabel?: string;
  /** Optional helper hint shown inside the dropzone. */
  hint?: string;
  /** Optional error callback if parent wants to mirror OCR errors. */
  onError?: (message: string) => void;
}

export const ImageToTextBar: React.FC<ImageToTextBarProps> = ({
  onExtractedText,
  onClearText,
  currentText = '',
  compact = false,
  buttonLabel = 'Upload Image (Auto OCR)',
  hint = 'Drop photo of notes, textbook page, or question paper (JPG, PNG, WEBP)',
  onError,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [lastFile, setLastFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [completedInfo, setCompletedInfo] = useState<{
    fileName: string;
    detectedLanguage?: string;
    charCount: number;
    compressionLabel?: string;
  } | null>(null);
  const [savedOcr, setSavedOcr] = useState<OcrExtractMeta | null>(() => getLastOcr());

  useEffect(() => {
    const refresh = () => setSavedOcr(getLastOcr());
    window.addEventListener('sv-ocr-updated', refresh);
    return () => window.removeEventListener('sv-ocr-updated', refresh);
  }, []);

  const runExtraction = async (file: File) => {
    if (!isSupportedImageFile(file)) {
      const msg = 'Unsupported image format. Please upload a JPG, JPEG, PNG, or WEBP photo.';
      setError(msg);
      onError?.(msg);
      return;
    }

    setError('');
    setWarning('');
    setCompletedInfo(null);
    setLastFile(file);
    setBusy(true);
    setStatusMsg('Preparing & compressing photo...');

    try {
      const compressed = await compressImageFile(file, undefined, (p) => {
        setStatusMsg(p.message);
      });
      setPreviewUrl(compressed.dataUrl);
      setStatusMsg('Extracting text from image...');

      const res = await fetch('/api/ai/extract-image-text', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          base64Data: compressed.dataUrl,
          mimeType: compressed.mimeType,
          fileName: file.name,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not extract text from this image. Try a clearer photo.');
      }

      const extractedText = String(data.extractedText || '').trim();
      const warnMsg = String(data.warning || '').trim();
      const compressionLabel = compressed.wasCompressed
        ? `${formatBytes(compressed.originalBytes)} → ${formatBytes(compressed.compressedBytes)}`
        : undefined;

      if (!extractedText) {
        const noTextMsg = warnMsg || 'No readable text found in this image. Try a brighter, sharper photo.';
        setWarning(noTextMsg);
        onError?.(noTextMsg);
        return;
      }

      const meta: OcrExtractMeta = {
        fileName: file.name,
        detectedLanguage: data.detectedLanguage || undefined,
        hasUnclear: Boolean(data.hasUnclear),
        warning: warnMsg || undefined,
        originalBytes: compressed.originalBytes,
        compressedBytes: compressed.compressedBytes,
        wasCompressed: compressed.wasCompressed,
        text: extractedText,
      };

      saveLastOcr(meta);
      setSavedOcr(meta);
      window.dispatchEvent(new Event('sv-ocr-updated'));

      setCompletedInfo({
        fileName: file.name,
        detectedLanguage: meta.detectedLanguage,
        charCount: extractedText.length,
        compressionLabel,
      });
      if (warnMsg) setWarning(warnMsg);

      // Automatically fill the parent's existing Paste Text box
      onExtractedText(extractedText, meta);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Automatic text extraction failed. Please try again.';
      setError(msg);
      onError?.(msg);
    } finally {
      setBusy(false);
      setStatusMsg('');
    }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void runExtraction(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void runExtraction(file);
  };

  const handleClear = () => {
    setError('');
    setWarning('');
    setCompletedInfo(null);
    setPreviewUrl('');
    setLastFile(null);
    onClearText?.();
  };

  const handleUseLastOcr = () => {
    const latest = getLastOcr();
    if (!latest) return;
    setError('');
    setWarning(latest.warning || '');
    setCompletedInfo({
      fileName: latest.fileName,
      detectedLanguage: latest.detectedLanguage,
      charCount: latest.text.length,
    });
    onExtractedText(latest.text, latest);
  };

  const showClear = Boolean(onClearText) && Boolean(currentText.trim() || previewUrl || completedInfo);
  const showUseLast =
    Boolean(savedOcr?.text) &&
    savedOcr?.text !== currentText &&
    !busy &&
    !currentText.trim();

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!busy) setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
      className={`rounded-xl border-2 border-dashed transition-all ${
        dragOver
          ? 'border-[#7047EB] bg-[#7047EB]/12 dark:bg-[#7047EB]/20 scale-[1.005]'
          : busy
            ? 'border-[#7047EB]/60 bg-[#7047EB]/6 dark:bg-[#7047EB]/12'
            : 'border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC]/70 dark:bg-[#0B0F21]/70 hover:border-[#7047EB]/50'
      } ${compact ? 'px-3 py-2' : 'px-3.5 py-2.5'}`}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        onChange={handleFileInput}
        className="hidden"
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#7047EB] hover:bg-[#5E36D6] px-3 py-1.5 text-xs font-bold text-white transition disabled:opacity-60 cursor-pointer shrink-0 shadow-xs"
          >
            {busy ? <CursorClickLoader size="xs" tone="light" /> : <ImagePlus className="w-3.5 h-3.5" />}
            <span>{busy ? 'Extracting...' : buttonLabel}</span>
          </button>

          {showUseLast && savedOcr && (
            <button
              type="button"
              onClick={handleUseLastOcr}
              className="inline-flex items-center gap-1 rounded-lg border border-[#7047EB]/40 bg-white dark:bg-[#131936] px-2.5 py-1.5 text-[11px] font-bold text-[#7047EB] dark:text-[#C4B5FD] hover:bg-[#7047EB]/10 transition cursor-pointer shrink-0"
              title={`Paste extracted text from ${savedOcr.fileName}`}
            >
              <ClipboardPaste className="w-3 h-3" />
              Use Last OCR
            </button>
          )}

          {!busy && !compact && (
            <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {dragOver ? 'Drop image here to auto-extract text!' : hint}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {lastFile && !busy && (
            <button
              type="button"
              onClick={() => void runExtraction(lastFile)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[#7047EB] hover:text-[#7047EB] transition cursor-pointer"
              title="Run OCR again on this image"
            >
              <RefreshCw className="w-3 h-3" />
              Extract Again
            </button>
          )}
          {showClear && (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] px-2.5 py-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/20 transition cursor-pointer"
              title="Clear extracted text"
            >
              <Trash2 className="w-3 h-3" />
              Clear Text
            </button>
          )}
        </div>
      </div>

      {/* OCR Processing Animation */}
      {busy && (
        <div className="mt-2.5 flex items-center gap-2.5 rounded-xl bg-[#7047EB]/8 dark:bg-[#7047EB]/18 px-3 py-2 text-xs font-semibold text-[#7047EB] dark:text-[#C4B5FD]">
          <CursorClickLoader size="sm" />
          <span>{statusMsg || 'Extracting text from image...'}</span>
        </div>
      )}

      {/* Extraction Completed Notification */}
      {completedInfo && !busy && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 px-2.5 py-1.5 text-[11px] text-emerald-800 dark:text-emerald-200">
          {previewUrl && (
            <img
              src={previewUrl}
              alt={completedInfo.fileName}
              className="w-7 h-7 rounded object-cover border border-emerald-300 dark:border-emerald-700 shrink-0"
            />
          )}
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span className="font-semibold">
            Text extracted &amp; filled automatically ({completedInfo.charCount.toLocaleString()} chars)
          </span>
          {completedInfo.detectedLanguage && completedInfo.detectedLanguage !== 'Unknown' && (
            <span className="font-medium text-emerald-700 dark:text-emerald-300">
              · {completedInfo.detectedLanguage}
            </span>
          )}
          {completedInfo.compressionLabel && (
            <span className="text-emerald-700/80 dark:text-emerald-300/80">
              · Compressed {completedInfo.compressionLabel}
            </span>
          )}
        </div>
      )}

      {/* Unclear / Low-quality Warning */}
      {warning && !busy && (
        <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 px-2.5 py-1.5 text-[11px] text-amber-800 dark:text-amber-300">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{warning}</span>
        </div>
      )}

      {/* Error */}
      {error && !busy && (
        <p className="mt-2 rounded-lg bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 dark:text-rose-300">
          {error}
        </p>
      )}
    </div>
  );
};
