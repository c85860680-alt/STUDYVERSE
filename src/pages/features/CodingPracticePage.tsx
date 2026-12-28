import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Lightbulb, Play, RotateCcw, XCircle } from 'lucide-react';
import { CODING_EXERCISES } from '../../data/catalog';
import { apiPost } from '../../lib/api';
import { useApp } from '../../context/AppContext';
import { StudyverseSpinner } from '../../components/Brand';
import { SaveToNotebookButton } from '../../components/notebook/SaveToNotebookUI';
import { StudyFileUploadButton } from '../../components/FileUploadButton';
import type { CodingExercise } from '../../types/studyverse';

interface TestOutput {
  input: string;
  expected: string;
  actual: string;
  passed: boolean;
}

export const CodingPracticePage: React.FC = () => {
  const { recordQuizResult } = useApp();
  const [langFilter, setLangFilter] = useState<'all' | 'html' | 'css' | 'javascript' | 'python'>('all');
  const [exercise, setExercise] = useState<CodingExercise>(CODING_EXERCISES[0]);
  const [code, setCode] = useState<string>(CODING_EXERCISES[0].starterCode);
  const [results, setResults] = useState<TestOutput[]>([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [aiHint, setAiHint] = useState('');
  const [loading, setLoading] = useState(false);
  const [previewDoc, setPreviewDoc] = useState('');
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const visibleExercises = langFilter === 'all' ? CODING_EXERCISES : CODING_EXERCISES.filter((e) => e.language === langFilter);

  const selectExercise = (ex: CodingExercise) => {
    setExercise(ex);
    setCode(ex.starterCode);
    setResults([]);
    setErrorMsg('');
    setAiHint('');
    setPreviewDoc(ex.language === 'html' || ex.language === 'css' ? ex.starterCode : '');
  };

  // Receive sandboxed JS test results via postMessage from isolated iframe
  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      if (ev.data?.source !== 'sv-js-sandbox') return;
      if (ev.source !== iframeRef.current?.contentWindow) return;
      setLoading(false);
      if (ev.data.error) {
        setErrorMsg(String(ev.data.error));
        return;
      }
      const outs = Array.isArray(ev.data.results) ? (ev.data.results as TestOutput[]) : [];
      setResults(outs);
      const passedCount = outs.filter((o) => o.passed).length;
      if (outs.length) {
        void recordQuizResult({
          source: 'coding',
          title: exercise.title,
          subject: 'Computer Science',
          correctCount: passedCount,
          totalQuestions: outs.length,
          accuracyPercent: Math.round((passedCount / outs.length) * 100),
          durationSeconds: 120,
        });
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [exercise.title, recordQuizResult]);

  const runTests = async () => {
    setErrorMsg('');
    setResults([]);

    if (exercise.language === 'html' || exercise.language === 'css') {
      setPreviewDoc(code);
      const lower = code.toLowerCase();
      const checks: TestOutput[] =
        exercise.language === 'html'
          ? [
              { input: 'Contains <h2>', expected: 'present', actual: lower.includes('<h2') ? 'present' : 'missing', passed: lower.includes('<h2') },
              { input: 'Contains <p>', expected: 'present', actual: lower.includes('<p') ? 'present' : 'missing', passed: lower.includes('<p') },
              { input: 'Contains <button>', expected: 'present', actual: lower.includes('<button') ? 'present' : 'missing', passed: lower.includes('<button') },
            ]
          : [
              { input: 'Uses flex layout', expected: 'present', actual: lower.includes('flex') ? 'present' : 'missing', passed: lower.includes('flex') },
              { input: 'Uses linear-gradient', expected: 'present', actual: lower.includes('linear-gradient') ? 'present' : 'missing', passed: lower.includes('linear-gradient') },
            ];
      setResults(checks);
      return;
    }

    if (exercise.language === 'javascript') {
      // Execute strictly inside sandboxed iframe (allow-scripts ONLY, no same-origin access)
      setLoading(true);
      const fnName = exercise.functionName || 'solve';
      const payloadTests = JSON.stringify(exercise.tests);
      const escapedCode = JSON.stringify(code);
      const srcDoc = `<!doctype html><html><body><script>
        try {
          const userFn = new Function(${escapedCode} + "; return typeof ${fnName} === 'function' ? ${fnName} : null;")();
          if (!userFn) {
            parent.postMessage({ source: 'sv-js-sandbox', error: 'Function ${fnName}() not found.' }, '*');
          } else {
            const tests = ${payloadTests};
            const results = tests.map(t => {
              const out = userFn.apply(null, t.args || []);
              const actual = String(out);
              return { input: t.input, expected: t.expected, actual, passed: actual === t.expected };
            });
            parent.postMessage({ source: 'sv-js-sandbox', results }, '*');
          }
        } catch (err) {
          parent.postMessage({ source: 'sv-js-sandbox', error: err.message || String(err) }, '*');
        }
      <\/script></body></html>`;
      setPreviewDoc(srcDoc);
      // Force reload iframe with new srcdoc
      if (iframeRef.current) {
        iframeRef.current.srcdoc = srcDoc;
      }
      return;
    }

    // Python: safe structured server tracing (never shell-executes untrusted code)
    setLoading(true);
    try {
      const res = await apiPost<{ syntaxError: string; results: TestOutput[]; feedback: string }>('/api/ai/python-check', {
        code,
        challenge: exercise.description,
        tests: exercise.tests,
      });
      if (res.syntaxError) setErrorMsg(res.syntaxError);
      setResults(res.results || []);
      if (res.feedback) setAiHint(res.feedback);
      const passedCount = (res.results || []).filter((o) => o.passed).length;
      if (res.results?.length) {
        void recordQuizResult({
          source: 'coding',
          title: exercise.title,
          subject: 'Computer Science',
          correctCount: passedCount,
          totalQuestions: res.results.length,
          accuracyPercent: Math.round((passedCount / res.results.length) * 100),
          durationSeconds: 120,
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Python check failed.');
    } finally {
      setLoading(false);
    }
  };

  const getAiHint = async () => {
    setLoading(true);
    try {
      const summary = results.map((r) => `${r.input}: ${r.passed ? 'PASS' : `FAIL (got ${r.actual})`}`).join('; ');
      const res = await apiPost<{ hint: string }>('/api/ai/coding-hint', {
        language: exercise.language,
        challenge: exercise.description,
        code,
        testSummary: summary,
      });
      setAiHint(res.hint);
    } catch {
      setAiHint(exercise.hint);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-[#10152B] dark:text-white">Coding Practice</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            HTML, CSS, JavaScript (isolated sandbox iframe), and Python exercises with automated checks.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'html', 'css', 'javascript', 'python'] as const).map((l) => (
            <button
              key={l}
              onClick={() => setLangFilter(l)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold uppercase cursor-pointer ${
                langFilter === l
                  ? 'bg-[#10152B] dark:bg-white text-white dark:text-[#10152B]'
                  : 'border border-[#E4E7F5] dark:border-[#222B52] text-slate-600 dark:text-slate-300'
              }`}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-2.5">
          {visibleExercises.map((ex) => (
            <button
              key={ex.id}
              onClick={() => selectExercise(ex)}
              className={`w-full text-left rounded-2xl border p-4 transition cursor-pointer ${
                exercise.id === ex.id
                  ? 'border-[#3978F6] bg-[#3978F6]/10 dark:bg-[#3978F6]/20'
                  : 'border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] hover:border-[#3978F6]/50'
              }`}
            >
              <div className="text-[11px] font-semibold text-[#3978F6] uppercase">
                {ex.language} · {ex.level}
              </div>
              <div className="mt-1 text-sm font-bold text-[#10152B] dark:text-white">{ex.title}</div>
            </button>
          ))}
        </div>

        <div className="lg:col-span-8 space-y-4">
          <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6">
            <div className="text-xs font-semibold text-[#7047EB] dark:text-[#A78BFA] uppercase">
              {exercise.language} · {exercise.level}
            </div>
            <h3 className="mt-1 text-lg font-bold text-[#10152B] dark:text-white">{exercise.title}</h3>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">{exercise.description}</p>

            <textarea
              rows={10}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              spellCheck={false}
              className="mt-4 w-full rounded-xl bg-[#0B0F21] text-slate-100 font-mono text-xs sm:text-sm p-4 leading-relaxed border border-[#222B52] focus:outline-none focus:ring-2 focus:ring-[#3978F6]"
            />

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                onClick={() => void runTests()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-semibold text-white sv-gradient-bg disabled:opacity-50 cursor-pointer"
              >
                <Play className="w-4 h-4" /> Run Tests
              </button>
              <button
                onClick={() => void getAiHint()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] px-4 py-2.5 text-sm font-semibold text-[#10152B] dark:text-white cursor-pointer"
              >
                <Lightbulb className="w-4 h-4 text-[#FF914D]" /> Hint
              </button>
              <button
                onClick={() => setCode(exercise.starterCode)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-500 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset
              </button>
              <StudyFileUploadButton
                compact
                allowRawCode
                label="Upload Code"
                onExtracted={(res) => {
                  setErrorMsg('');
                  setCode(res.content);
                }}
                onError={(msg) => setErrorMsg(msg)}
              />
              <SaveToNotebookButton
                compact
                draft={{
                  title: `Code: ${exercise.title}`,
                  content: `Language: ${exercise.language.toUpperCase()} · ${exercise.level}\nChallenge: ${exercise.description}\n\n\`\`\`${exercise.language}\n${code}\n\`\`\`${aiHint ? `\n\nAI Hint:\n${aiHint}` : ''}${results.length ? `\n\nTests Passed: ${results.filter((r) => r.passed).length}/${results.length}` : ''}`,
                  saveAs: 'both',
                  sourceType: 'note',
                  artifactKind: 'note',
                  featureLabel: 'Coding Practice',
                }}
              />
              {loading && <StudyverseSpinner size="sm" label="Running checks..." />}
            </div>

            {aiHint && (
              <div className="mt-4 rounded-xl bg-[#FF914D]/10 border border-[#FF914D]/30 p-3.5 text-xs text-[#10152B] dark:text-slate-100">
                <strong>Hint:</strong> {aiHint}
              </div>
            )}
            {errorMsg && (
              <div className="mt-4 rounded-xl bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 p-3.5 text-xs text-rose-700 dark:text-rose-300 font-mono">
                {errorMsg}
              </div>
            )}
          </div>

          {/* Isolated Preview / Sandbox Runner */}
          <iframe
            ref={iframeRef}
            title="Isolated Code Sandbox"
            sandbox="allow-scripts"
            srcDoc={previewDoc}
            className={
              exercise.language === 'html' || exercise.language === 'css'
                ? 'w-full h-48 rounded-2xl border border-[#E4E7F5] dark:border-[#222B52] bg-white'
                : 'hidden'
            }
          />

          {results.length > 0 && (
            <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-5 space-y-2.5">
              <h4 className="text-sm font-bold text-[#10152B] dark:text-white">Test Case Results</h4>
              {results.map((r, i) => (
                <div
                  key={i}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21] px-3.5 py-2.5 text-xs font-mono"
                >
                  <div className="flex items-center gap-2">
                    {r.passed ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                    )}
                    <span className="text-[#10152B] dark:text-white">{r.input}</span>
                  </div>
                  <span className={r.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                    Expected {r.expected} · Got {r.actual}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
