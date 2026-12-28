import React, { useEffect, useState } from 'react';
import { BookmarkPlus, FileText, FileUp, ScanText } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SUBJECTS } from '../../data/catalog';
import { apiPost } from '../../lib/api';
import {
  analyzeDocumentChunked,
  compressImageFile,
  formatBytes,
  getUploadConfig,
  processStudyFile,
  splitIntoOrderedChunks,
  type UploadConfig,
  type UploadProgress,
} from '../../lib/documentProcessor';
import { StudyverseSpinner } from '../../components/Brand';
import { MarkdownView } from '../../components/MarkdownView';
import { SaveToNotebookButton } from '../../components/notebook/SaveToNotebookUI';
import { ImageToTextBar } from '../../components/ImageToTextBar';

interface PdfResult {
  title: string;
  extractedExcerpt: string;
  summary: string;
  keyPoints: string[];
  questions: { question: string; answer: string; explanation: string }[];
  pageCount?: number;
  chunkCount?: number;
  processedChars?: number;
}

interface OcrResult {
  extractedText: string;
  structuredNotes: string;
  keyTerms: string[];
  quizQuestions: { question: string; answer: string }[];
}

export const DocumentToolsPage: React.FC<{ mode: 'pdf' | 'ocr' }> = ({ mode }) => {
  const { profile, language, saveNote, recordStudyActivity } = useApp();
  const [subject, setSubject] = useState(SUBJECTS[0]);
  const [fileName, setFileName] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [metaNote, setMetaNote] = useState('');
  const [savedMsg, setSavedMsg] = useState('');
  const [pdfResult, setPdfResult] = useState<PdfResult | null>(null);
  const [ocrResult, setOcrResult] = useState<OcrResult | null>(null);
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const [uploadConfig, setUploadConfig] = useState<UploadConfig | null>(null);
  const [showManual, setShowManual] = useState(false);
  const [manualTitle, setManualTitle] = useState('');
  const [manualText, setManualText] = useState('');

  useEffect(() => {
    void getUploadConfig().then(setUploadConfig);
  }, []);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setWarning('');
    setMetaNote('');
    setSavedMsg('');
    setPdfResult(null);
    setOcrResult(null);
    setFileName(file.name);
    setLoading(true);
    setProgress({ stage: 'validating', percent: 3, message: 'Preparing file...' });

    try {
      if (mode === 'pdf') {
        const processed = await processStudyFile(file, {
          language,
          onProgress: (p) => setProgress(p),
        });
        if (processed.warning) setWarning(processed.warning);

        const data = await analyzeDocumentChunked(processed, {
          gradeLevel: profile?.gradeLevel || 10,
          language,
          onProgress: (p) => setProgress(p),
        });
        setPdfResult(data);
        setMetaNote(
          [
            formatBytes(file.size),
            data.pageCount ? `${data.pageCount} page${data.pageCount === 1 ? '' : 's'}` : null,
            data.chunkCount && data.chunkCount > 1 ? `${data.chunkCount} chunks processed in order` : 'Single chunk',
          ]
            .filter(Boolean)
            .join(' · ')
        );
      } else {
        const compressed = await compressImageFile(file, undefined, (p) => setProgress(p));
        setPreviewUrl(compressed.dataUrl);
        setProgress({ stage: 'ocr', percent: 65, message: 'Reading handwriting and formatting notes...' });
        const data = await apiPost<OcrResult>('/api/ai/ocr-handwriting', {
          base64Data: compressed.dataUrl,
          mimeType: compressed.mimeType,
          gradeLevel: profile?.gradeLevel || 10,
          language,
        });
        setOcrResult(data);
        if (data.extractedText) {
          setManualText(data.extractedText);
          setManualTitle(file.name.replace(/\.[^.]+$/, ''));
          setShowManual(true);
        }
        setMetaNote(
          compressed.wasCompressed
            ? `Auto-compressed from ${formatBytes(compressed.originalBytes)} to ${formatBytes(compressed.compressedBytes)} before OCR`
            : `Original size: ${formatBytes(compressed.originalBytes)}`
        );
      }
      setProgress(null);
      void recordStudyActivity(6, 1);
    } catch (err) {
      setProgress(null);
      setError(err instanceof Error ? err.message : 'Processing failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualText.trim();
    if (cleaned.length < 20) {
      setError('Please paste at least a short paragraph of text.');
      return;
    }
    setError('');
    setWarning('');
    setMetaNote('');
    setSavedMsg('');
    setPdfResult(null);
    setOcrResult(null);
    setLoading(true);
    setFileName(manualTitle.trim() || 'Manual Text Input');

    try {
      const cfg = uploadConfig ?? (await getUploadConfig());
      const chunks = splitIntoOrderedChunks(cleaned, cfg.chunkCharSize);
      const data = await analyzeDocumentChunked(
        {
          title: manualTitle.trim() || 'Pasted Notes',
          content: cleaned.slice(0, cfg.maxSourceChars),
          sourceType: 'text',
          fileName: manualTitle.trim() || 'manual-notes.txt',
          chunkCount: chunks.length,
          chunks,
          originalBytes: cleaned.length,
          processedBytes: Math.min(cleaned.length, cfg.maxSourceChars),
        },
        {
          gradeLevel: profile?.gradeLevel || 10,
          language,
          onProgress: (p) => setProgress(p),
        }
      );
      setPdfResult(data);
      setMetaNote(`${cleaned.length.toLocaleString()} chars · ${chunks.length} chunk${chunks.length === 1 ? '' : 's'}`);
      setProgress(null);
      void recordStudyActivity(6, 1);
    } catch (err) {
      setProgress(null);
      setError(err instanceof Error ? err.message : 'Could not analyze manual text.');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (mode === 'pdf' && pdfResult) {
      await saveNote({
        title: pdfResult.title || fileName || 'Document Summary',
        subject,
        source: 'pdf',
        content: `${pdfResult.summary}\n\nKey Points:\n${pdfResult.keyPoints.map((p) => `- ${p}`).join('\n')}`,
      });
      setSavedMsg('Summary saved to your offline notes.');
    } else if (mode === 'ocr' && ocrResult) {
      await saveNote({
        title: fileName ? `Notes: ${fileName}` : 'Handwritten Note',
        subject,
        source: 'ocr',
        content: ocrResult.structuredNotes || ocrResult.extractedText,
      });
      setSavedMsg('Recognized notes saved offline.');
    }
  };

  const maxDocLabel = uploadConfig ? `${uploadConfig.maxUploadMb} MB` : '50 MB';
  const maxImgLabel = uploadConfig ? `${uploadConfig.maxBinaryMb} MB` : '2.8 MB';

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-extrabold text-[#10152B] dark:text-white">
              {mode === 'pdf' ? 'PDF & DOCX Upload & Chapter Summary' : 'Handwriting Recognition (OCR)'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {mode === 'pdf'
                ? `Upload PDF, DOCX, TXT, or Markdown up to ${maxDocLabel} — extracted locally in page order and analyzed in chunks.`
                : `Upload a clear photo of handwritten notes — large images are auto-compressed to fit the ${maxImgLabel} inline OCR limit.`}
            </p>
          </div>
          <select
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-xs font-semibold text-[#10152B] dark:text-white"
          >
            {SUBJECTS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>

        <label className="mt-6 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] p-10 text-center cursor-pointer hover:border-[#7047EB] transition">
          {mode === 'pdf' ? (
            <FileUp className="w-8 h-8 text-[#3978F6]" />
          ) : (
            <ScanText className="w-8 h-8 text-[#E83E8C]" />
          )}
          <span className="mt-3 text-sm font-bold text-[#10152B] dark:text-white">
            {fileName || (mode === 'pdf' ? `Choose a PDF, DOCX, TXT, or MD file (up to ${maxDocLabel})` : 'Upload a photo of handwritten notes (JPG, PNG, WebP — auto-compressed)')}
          </span>
          <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {mode === 'pdf'
              ? 'Preserves [Page N] markers, headings & document order across chunked analysis'
              : `Auto-resized & compressed client-side before sending to OCR`}
          </span>
          <input
            type="file"
            accept={mode === 'pdf' ? '.pdf,.docx,.txt,.md,.csv,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'image/*'}
            onChange={(e) => void handleFile(e)}
            disabled={loading}
            className="sr-only"
          />
        </label>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowManual((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7047EB] dark:text-[#C4B5FD] hover:underline cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            {showManual ? 'Hide manual text input' : 'Or paste text manually instead of uploading'}
          </button>
          {metaNote && (
            <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">{metaNote}</span>
          )}
        </div>

        {showManual && (
          <form onSubmit={(e) => void handleManualSubmit(e)} className="mt-4 space-y-3 rounded-2xl bg-[#F5F6FC] dark:bg-[#0B0F21] p-4 border border-[#E4E7F5] dark:border-[#222B52]">
            <ImageToTextBar
              compact
              currentText={manualText}
              buttonLabel="Upload Image (Auto OCR)"
              onExtractedText={(text, meta) => {
                setError('');
                setManualText(text);
                if (!manualTitle.trim()) setManualTitle(meta.fileName.replace(/\.[^.]+$/, ''));
              }}
              onClearText={() => setManualText('')}
              onError={(msg) => setError(msg)}
            />
            <input
              type="text"
              value={manualTitle}
              onChange={(e) => setManualTitle(e.target.value)}
              placeholder="Optional document title (e.g., Chapter 4 Notes)"
              className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] px-3 py-2 text-xs text-[#10152B] dark:text-white"
            />
            <textarea
              rows={5}
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              placeholder="Paste your chapter text, study notes, or OCR transcript here..."
              className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] px-3 py-2 text-xs text-[#10152B] dark:text-white"
            />
            <button
              type="submit"
              disabled={loading || manualText.trim().length < 20}
              className="rounded-xl bg-[#7047EB] px-4 py-2 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
            >
              Analyze Pasted Text
            </button>
          </form>
        )}

        {loading && (
          <div className="mt-5 space-y-2.5">
            <div className="flex justify-center">
              <StudyverseSpinner label={progress?.message || (mode === 'pdf' ? 'Extracting and summarizing document...' : 'Compressing and reading handwriting...')} />
            </div>
            {progress && (
              <div className="max-w-md mx-auto">
                <div className="h-2 rounded-full bg-[#E4E7F5] dark:bg-[#222B52] overflow-hidden">
                  <div
                    className="h-full sv-gradient-bg transition-all duration-300"
                    style={{ width: `${Math.max(4, Math.min(100, progress.percent))}%` }}
                  />
                </div>
                <p className="mt-1 text-center text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {progress.percent}% · {progress.message}
                </p>
              </div>
            )}
          </div>
        )}
        {warning && (
          <p className="mt-4 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
            {warning}
          </p>
        )}
        {error && (
          <p className="mt-4 rounded-xl bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
            {error}
          </p>
        )}
      </div>

      {mode === 'ocr' && previewUrl && (
        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-4">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">Uploaded Image Preview</p>
          <img src={previewUrl} alt="Uploaded handwritten note" className="max-h-72 rounded-xl object-contain mx-auto" />
        </div>
      )}

      {pdfResult && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-lg font-bold text-[#10152B] dark:text-white">{pdfResult.title}</h3>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => void handleSave()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#7047EB] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  <BookmarkPlus className="w-4 h-4" /> Save Offline
                </button>
                <SaveToNotebookButton
                  draft={{
                    title: pdfResult.title || fileName || 'Document Chapter',
                    content: `${pdfResult.summary}\n\nKey Points:\n${pdfResult.keyPoints.map((p) => `- ${p}`).join('\n')}\n\nExtracted Text:\n${pdfResult.extractedExcerpt}\n\nPractice Questions:\n${pdfResult.questions.map((q, i) => `${i + 1}. ${q.question}\nAnswer: ${q.answer}`).join('\n\n')}`,
                    saveAs: 'both',
                    sourceType: 'pdf',
                    artifactKind: 'study_guide',
                    featureLabel: 'Document Upload',
                  }}
                />
              </div>
            </div>
            {savedMsg && <p className="mt-2 text-xs text-emerald-600 dark:text-emerald-400">{savedMsg}</p>}
            <h4 className="mt-4 text-sm font-bold text-[#10152B] dark:text-white">Chapter Summary</h4>
            <MarkdownView content={pdfResult.summary} className="mt-1.5" />
            <h4 className="mt-5 text-sm font-bold text-[#10152B] dark:text-white">Key Points</h4>
            <ul className="mt-2 list-disc pl-5 space-y-1 text-sm text-slate-700 dark:text-slate-200">
              {pdfResult.keyPoints.map((kp, i) => (
                <li key={i}>{kp}</li>
              ))}
            </ul>
            <h4 className="mt-5 text-sm font-bold text-[#10152B] dark:text-white">Extracted Text Excerpt</h4>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 bg-[#F5F6FC] dark:bg-[#0B0F21] rounded-xl p-3 leading-relaxed">
              {pdfResult.extractedExcerpt}
            </p>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6">
            <h3 className="text-base font-bold text-[#10152B] dark:text-white">Generated Practice Questions</h3>
            <div className="mt-4 space-y-4">
              {pdfResult.questions.map((q, i) => (
                <details key={i} className="rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21] p-4">
                  <summary className="text-sm font-semibold text-[#10152B] dark:text-white cursor-pointer">
                    {i + 1}. {q.question}
                  </summary>
                  <p className="mt-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">Answer: {q.answer}</p>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{q.explanation}</p>
                </details>
              ))}
            </div>
          </div>
        </div>
      )}

      {ocrResult && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-lg font-bold text-[#10152B] dark:text-white">Extracted Notes</h3>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => void handleSave()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#7047EB] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  <BookmarkPlus className="w-4 h-4" /> Save Offline
                </button>
                <SaveToNotebookButton
                  draft={{
                    title: fileName ? `Handwritten: ${fileName}` : 'Handwritten Note',
                    content: `${ocrResult.structuredNotes || ''}\n\nExtracted Text:\n${ocrResult.extractedText}`,
                    saveAs: 'both',
                    sourceType: 'image',
                    artifactKind: 'note',
                    featureLabel: 'Handwriting OCR',
                  }}
                />
              </div>
            </div>
            {savedMsg && <p className="mt-2 text-xs text-emerald-600 dark:text-emerald-400">{savedMsg}</p>}
            <h4 className="mt-4 text-xs font-semibold text-slate-500 dark:text-slate-400">Raw OCR Transcription</h4>
            <pre className="mt-1.5 whitespace-pre-wrap font-mono text-xs bg-[#F5F6FC] dark:bg-[#0B0F21] rounded-xl p-4 text-slate-700 dark:text-slate-200">
              {ocrResult.extractedText}
            </pre>
            <h4 className="mt-5 text-xs font-semibold text-slate-500 dark:text-slate-400">Formatted Study Notes</h4>
            <MarkdownView content={ocrResult.structuredNotes} className="mt-1.5" />
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6">
            <h3 className="text-base font-bold text-[#10152B] dark:text-white">Quiz from Your Handwriting</h3>
            <div className="mt-4 space-y-3">
              {ocrResult.quizQuestions.map((q, i) => (
                <details key={i} className="rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21] p-4">
                  <summary className="text-sm font-semibold text-[#10152B] dark:text-white cursor-pointer">
                    {i + 1}. {q.question}
                  </summary>
                  <p className="mt-2 text-xs text-emerald-600 dark:text-emerald-400 font-medium">{q.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
