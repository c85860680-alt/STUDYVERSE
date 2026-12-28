import React, { useState } from 'react';
import { BookmarkPlus, FileUp, ScanText } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SUBJECTS } from '../../data/catalog';
import { apiPost } from '../../lib/api';
import { StudyverseSpinner } from '../../components/Brand';
import { MarkdownView } from '../../components/MarkdownView';
import { SaveToNotebookButton } from '../../components/notebook/SaveToNotebookUI';

interface PdfResult {
  title: string;
  extractedExcerpt: string;
  summary: string;
  keyPoints: string[];
  questions: { question: string; answer: string; explanation: string }[];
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
  const [savedMsg, setSavedMsg] = useState('');
  const [pdfResult, setPdfResult] = useState<PdfResult | null>(null);
  const [ocrResult, setOcrResult] = useState<OcrResult | null>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setSavedMsg('');
    setPdfResult(null);
    setOcrResult(null);
    setFileName(file.name);

    if (file.size > 7 * 1024 * 1024) {
      setError('Please choose a file under 7 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      if (mode === 'ocr') setPreviewUrl(dataUrl);
      setLoading(true);
      try {
        if (mode === 'pdf') {
          const data = await apiPost<PdfResult>('/api/ai/pdf-analyze', {
            base64Data: dataUrl,
            fileName: file.name,
            gradeLevel: profile?.gradeLevel || 10,
            language,
          });
          setPdfResult(data);
        } else {
          const data = await apiPost<OcrResult>('/api/ai/ocr-handwriting', {
            base64Data: dataUrl,
            mimeType: file.type || 'image/jpeg',
            gradeLevel: profile?.gradeLevel || 10,
            language,
          });
          setOcrResult(data);
        }
        void recordStudyActivity(6, 1);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Processing failed. Please try again.');
      } finally {
        setLoading(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    if (mode === 'pdf' && pdfResult) {
      await saveNote({
        title: pdfResult.title || fileName || 'PDF Summary',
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

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-extrabold text-[#10152B] dark:text-white">
              {mode === 'pdf' ? 'PDF Upload & Chapter Summary' : 'Handwriting Recognition (OCR)'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {mode === 'pdf'
                ? 'Upload a PDF chapter to extract text, summarize key ideas, and generate revision questions.'
                : 'Upload a clear photo of handwritten notes to extract text, format notes, and create quiz questions.'}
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
            {fileName || (mode === 'pdf' ? 'Choose a PDF file (max 7 MB)' : 'Upload a photo of handwritten notes (JPG, PNG, WebP)')}
          </span>
          <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Processed securely through the server AI pipeline
          </span>
          <input
            type="file"
            accept={mode === 'pdf' ? 'application/pdf' : 'image/jpeg,image/png,image/webp'}
            onChange={(e) => void handleFile(e)}
            className="sr-only"
          />
        </label>

        {loading && (
          <div className="mt-5 flex justify-center">
            <StudyverseSpinner label={mode === 'pdf' ? 'Extracting and summarizing PDF...' : 'Reading handwriting and formatting notes...'} />
          </div>
        )}
        {error && <p className="mt-4 text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>}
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
                    title: pdfResult.title || fileName || 'PDF Chapter',
                    content: `${pdfResult.summary}\n\nKey Points:\n${pdfResult.keyPoints.map((p) => `- ${p}`).join('\n')}\n\nExtracted Text:\n${pdfResult.extractedExcerpt}\n\nPractice Questions:\n${pdfResult.questions.map((q, i) => `${i + 1}. ${q.question}\nAnswer: ${q.answer}`).join('\n\n')}`,
                    saveAs: 'both',
                    sourceType: 'pdf',
                    artifactKind: 'study_guide',
                    featureLabel: 'PDF Upload',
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
