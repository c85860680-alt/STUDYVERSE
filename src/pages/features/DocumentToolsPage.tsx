import React, { useEffect, useState } from 'react';
import { BookmarkPlus, FileText, ScanText } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SUBJECTS } from '../../data/catalog';
import {
  analyzeDocumentChunked,
  getUploadConfig,
  splitIntoOrderedChunks,
  type UploadConfig,
  type UploadProgress,
} from '../../lib/documentProcessor';
import { StudyverseSpinner } from '../../components/Brand';
import { MarkdownView } from '../../components/MarkdownView';
import { SaveToNotebookButton } from '../../components/notebook/SaveToNotebookUI';
import { OPEN_TEXT_QA_EVENT } from '../../components/GlobalTextQAOption';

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

export const DocumentToolsPage: React.FC<{ mode: 'pdf' | 'ocr' }> = ({ mode }) => {
  const { profile, language, saveNote, recordStudyActivity } = useApp();
  const [subject, setSubject] = useState(SUBJECTS[0]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [metaNote, setMetaNote] = useState('');
  const [savedMsg, setSavedMsg] = useState('');
  const [pdfResult, setPdfResult] = useState<PdfResult | null>(null);
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const [uploadConfig, setUploadConfig] = useState<UploadConfig | null>(null);
  const [manualTitle, setManualTitle] = useState('');
  const [manualText, setManualText] = useState('');

  useEffect(() => {
    void getUploadConfig().then(setUploadConfig);
  }, []);

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualText.trim();
    if (cleaned.length < 20) {
      setError('Please paste at least a short paragraph of text.');
      return;
    }
    setError('');
    setMetaNote('');
    setSavedMsg('');
    setPdfResult(null);
    setLoading(true);

    try {
      const cfg = uploadConfig ?? (await getUploadConfig());
      const chunks = splitIntoOrderedChunks(cleaned, cfg.chunkCharSize);
      const data = await analyzeDocumentChunked(
        {
          title: manualTitle.trim() || (mode === 'ocr' ? 'Cleaned Notes' : 'Pasted Chapter'),
          content: cleaned.slice(0, cfg.maxSourceChars),
          sourceType: 'text',
          fileName: manualTitle.trim() || 'pasted-notes.txt',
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
      setError(err instanceof Error ? err.message : 'Could not analyze pasted text.');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!pdfResult) return;
    await saveNote({
      title: pdfResult.title || manualTitle.trim() || 'Text Summary',
      subject,
      source: 'manual',
      content: `${pdfResult.summary}\n\nKey Points:\n${pdfResult.keyPoints.map((p) => `- ${p}`).join('\n')}`,
    });
    setSavedMsg('Summary saved to your offline notes.');
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="sv-squircle-icon w-11 h-11 bg-gradient-to-br from-[#3978F6] to-[#7047EB] text-white flex items-center justify-center shadow-sm">
              {mode === 'pdf' ? <FileText className="w-5 h-5" /> : <ScanText className="w-5 h-5" />}
            </span>
            <div>
              <h2 className="text-xl font-extrabold text-[#10152B] dark:text-white">
                {mode === 'pdf' ? 'Text Chapter Analyzer' : 'Text Cleanup & Q&A'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {mode === 'pdf'
                  ? 'Paste textbook chapters or long study notes to extract summaries, key points, and practice Q&A.'
                  : 'Paste rough or copied notes to organize key points, clean summaries, and study questions.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent(OPEN_TEXT_QA_EVENT))}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#7047EB]/35 bg-[#7047EB]/10 dark:bg-[#7047EB]/20 px-3 py-2 text-xs font-bold text-[#7047EB] dark:text-[#C4B5FD] cursor-pointer"
            >
              <ScanText className="w-3.5 h-3.5" /> Separate Q &amp; A
            </button>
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
        </div>

        <form onSubmit={(e) => void handleManualSubmit(e)} className="mt-5 space-y-3">
          <input
            type="text"
            value={manualTitle}
            onChange={(e) => setManualTitle(e.target.value)}
            placeholder="Optional title (e.g., Chapter 4 Notes)"
            className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3.5 py-2.5 text-sm text-[#10152B] dark:text-white"
          />
          <textarea
            rows={7}
            value={manualText}
            onChange={(e) => setManualText(e.target.value)}
            placeholder="Paste your chapter text, rough notes, or copied paragraphs here..."
            className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] p-3.5 text-sm text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
            required
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="submit"
              disabled={loading || manualText.trim().length < 20}
              className="rounded-xl sv-gradient-bg px-6 py-2.5 text-sm font-bold text-white disabled:opacity-50 cursor-pointer"
            >
              Analyze Pasted Text
            </button>
            {metaNote && (
              <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">{metaNote}</span>
            )}
          </div>
        </form>

        {loading && (
          <div className="mt-5 space-y-2.5">
            <div className="flex justify-center">
              <StudyverseSpinner label={progress?.message || 'Analyzing pasted text...'} />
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
        {error && (
          <p className="mt-4 rounded-xl bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
            {error}
          </p>
        )}
      </div>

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
                    title: pdfResult.title || manualTitle.trim() || 'Text Chapter Summary',
                    content: `${pdfResult.summary}\n\nKey Points:\n${pdfResult.keyPoints.map((p) => `- ${p}`).join('\n')}\n\nExcerpt:\n${pdfResult.extractedExcerpt}\n\nPractice Questions:\n${pdfResult.questions.map((q, i) => `${i + 1}. ${q.question}\nAnswer: ${q.answer}`).join('\n\n')}`,
                    saveAs: 'both',
                    sourceType: 'note',
                    artifactKind: 'study_guide',
                    featureLabel: mode === 'pdf' ? 'Text Chapter Analyzer' : 'Text Cleanup & Q&A',
                  }}
                />
              </div>
            </div>
            {savedMsg && <p className="mt-2 text-xs text-emerald-600 dark:text-emerald-400">{savedMsg}</p>}
            <h4 className="mt-4 text-sm font-bold text-[#10152B] dark:text-white">Summary</h4>
            <MarkdownView content={pdfResult.summary} className="mt-1.5" />
            <h4 className="mt-5 text-sm font-bold text-[#10152B] dark:text-white">Key Points</h4>
            <ul className="mt-2 list-disc pl-5 space-y-1 text-sm text-slate-700 dark:text-slate-200">
              {pdfResult.keyPoints.map((kp, i) => (
                <li key={i}>{kp}</li>
              ))}
            </ul>
            <h4 className="mt-5 text-sm font-bold text-[#10152B] dark:text-white">Text Excerpt</h4>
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
    </div>
  );
};
