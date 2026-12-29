import React, { useMemo, useState } from 'react';
import { Bookmark, Search } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { FORMULAS } from '../../data/catalog';
import { SaveToNotebookButton } from '../../components/notebook/SaveToNotebookUI';

export const FormulaSheetsPage: React.FC = () => {
  const { bookmarkedFormulas, toggleFormulaBookmark } = useApp();
  const [subject, setSubject] = useState<'All' | 'Mathematics' | 'Physics' | 'Chemistry' | 'Bookmarked'>('All');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return FORMULAS.filter((f) => {
      const catOk =
        subject === 'All'
          ? true
          : subject === 'Bookmarked'
          ? bookmarkedFormulas.includes(f.id)
          : f.subject === subject;
      const searchOk =
        !q ||
        f.title.toLowerCase().includes(q) ||
        f.topic.toLowerCase().includes(q) ||
        f.expression.toLowerCase().includes(q);
      return catOk && searchOk;
    });
  }, [subject, search, bookmarkedFormulas]);

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-[#10152B] dark:text-white">Formula Sheets</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Mathematics, Physics, and Chemistry quick-reference formulas with bookmarks.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-60">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search formula or topic..."
              className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] pl-9 pr-3 py-2 text-sm text-[#10152B] dark:text-white"
            />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(['All', 'Mathematics', 'Physics', 'Chemistry', 'Bookmarked'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setSubject(tab)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              subject === tab
                ? 'bg-[#10152B] dark:bg-white text-white dark:text-[#10152B]'
                : 'bg-white dark:bg-[#131936] text-slate-600 dark:text-slate-300 border border-[#E4E7F5] dark:border-[#222B52]'
            }`}
          >
            {tab}{tab === 'Bookmarked' ? ` (${bookmarkedFormulas.length})` : ''}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-10 text-center text-sm text-slate-500">
          No formulas match your filter.
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((f) => {
            const saved = bookmarkedFormulas.includes(f.id);
            return (
              <div
                key={f.id}
                className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-[#7047EB] dark:text-[#A78BFA]">
                      {f.subject} · {f.topic}
                    </span>
                    <button
                      onClick={() => void toggleFormulaBookmark(f.id)}
                      className={`p-1.5 rounded-lg cursor-pointer ${
                        saved ? 'text-[#FF914D]' : 'text-slate-400 hover:text-[#FF914D]'
                      }`}
                      aria-label={saved ? 'Remove bookmark' : 'Bookmark formula'}
                    >
                      <Bookmark className="w-4 h-4" fill={saved ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                  <h3 className="mt-1 text-base font-bold text-[#10152B] dark:text-white">{f.title}</h3>
                  <div className="mt-3 rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21] p-3.5 font-mono text-sm font-semibold text-[#10152B] dark:text-white text-center overflow-x-auto">
                    {f.expression}
                  </div>
                </div>
                <div className="mt-3 pt-3 border-t border-[#E4E7F5] dark:border-[#222B52] text-xs text-slate-500 dark:text-slate-400 flex items-end justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <p>{f.variables}</p>
                    <p className="font-medium text-slate-400">{f.gradeRange}</p>
                  </div>
                  <SaveToNotebookButton
                    compact
                    label="Save this in my Notebook"
                    draft={{
                      title: `${f.title} (${f.subject})`,
                      content: `Formula: ${f.expression}\nTopic: ${f.topic}\nVariables: ${f.variables}\nLevel: ${f.gradeRange}`,
                      saveAs: 'both',
                      sourceType: 'note',
                      artifactKind: 'note',
                      featureLabel: 'Formula Sheets',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
