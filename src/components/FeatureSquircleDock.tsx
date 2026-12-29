import React from 'react';
import { FEATURES } from '../data/catalog';
import { FeatureIcon } from './FeatureIcon';
import type { FeatureId, FeatureMeta } from '../types/studyverse';

/** Positive, vibrant gradient palette assigned per feature for joyful squircle icons */
export const FEATURE_SQUIRCLE_GRADIENTS: Record<FeatureId, string> = {
  'ai-tutor': 'from-[#7047EB] via-[#8B5CF6] to-[#3978F6] shadow-[#7047EB]/30',
  'notes-to-quiz': 'from-[#E83E8C] via-[#F43F5E] to-[#FF914D] shadow-[#E83E8C]/30',
  'pdf-upload': 'from-[#3978F6] via-[#2563EB] to-[#19B8A6] shadow-[#3978F6]/30',
  flashcards: 'from-[#FF914D] via-[#F59E0B] to-[#F43F5E] shadow-[#FF914D]/30',
  'mock-exams': 'from-[#7047EB] via-[#6366F1] to-[#E83E8C] shadow-[#7047EB]/30',
  'progress-dashboard': 'from-[#19B8A6] via-[#10B981] to-[#3978F6] shadow-[#19B8A6]/30',
  'voice-tutor': 'from-[#E83E8C] via-[#D946EF] to-[#7047EB] shadow-[#E83E8C]/30',
  'study-planner': 'from-[#3978F6] via-[#0EA5E9] to-[#19B8A6] shadow-[#3978F6]/30',
  'offline-mode': 'from-[#19B8A6] via-[#14B8A6] to-[#059669] shadow-[#19B8A6]/30',
  multilingual: 'from-[#FF914D] via-[#FB7185] to-[#E83E8C] shadow-[#FF914D]/30',
  'answer-checker': 'from-[#10B981] via-[#19B8A6] to-[#3978F6] shadow-[#10B981]/30',
  'group-study': 'from-[#3978F6] via-[#6366F1] to-[#7047EB] shadow-[#3978F6]/30',
  handwriting: 'from-[#E83E8C] via-[#EC4899] to-[#FF914D] shadow-[#E83E8C]/30',
  'teacher-dashboard': 'from-[#7047EB] via-[#7C3AED] to-[#0EA5E9] shadow-[#7047EB]/30',
  'parent-reports': 'from-[#19B8A6] via-[#06B6D4] to-[#3978F6] shadow-[#19B8A6]/30',
  'coding-practice': 'from-[#3978F6] via-[#4F46E5] to-[#7047EB] shadow-[#3978F6]/30',
  'english-speaking': 'from-[#EC4899] via-[#E83E8C] to-[#A855F7] shadow-[#E83E8C]/30',
  'formula-sheets': 'from-[#FF914D] via-[#F97316] to-[#EAB308] shadow-[#FF914D]/30',
  'revision-reminders': 'from-[#7047EB] via-[#A855F7] to-[#E83E8C] shadow-[#7047EB]/30',
  'accuracy-check': 'from-[#19B8A6] via-[#22C55E] to-[#3B82F6] shadow-[#19B8A6]/30',
  'study-streak': 'from-[#FF914D] via-[#F97316] to-[#EF4444] shadow-[#FF914D]/30',
  'answer-timer': 'from-[#E83E8C] via-[#F97316] to-[#FF914D] shadow-[#E83E8C]/30',
  'smart-summarizer': 'from-[#7047EB] via-[#A855F7] to-[#E83E8C] shadow-[#7047EB]/30',
  'mind-map': 'from-[#19B8A6] via-[#10B981] to-[#0EA5E9] shadow-[#19B8A6]/30',
  'doubt-solver': 'from-[#3978F6] via-[#6366F1] to-[#8B5CF6] shadow-[#3978F6]/30',
  'homework-helper': 'from-[#E83E8C] via-[#EC4899] to-[#7047EB] shadow-[#E83E8C]/30',
  'text-to-speech': 'from-[#FF914D] via-[#F59E0B] to-[#E83E8C] shadow-[#FF914D]/30',
  'notes-generator': 'from-[#19B8A6] via-[#06B6D4] to-[#3978F6] shadow-[#19B8A6]/30',
  gamification: 'from-[#F59E0B] via-[#FF914D] to-[#E83E8C] shadow-[#FF914D]/30',
  'group-chat': 'from-[#19B8A6] via-[#3978F6] to-[#7047EB] shadow-[#19B8A6]/30',
  'ai-chatbot': 'from-[#7047EB] via-[#3978F6] to-[#19B8A6] shadow-[#7047EB]/30',
};

const SHORT_LABELS: Record<FeatureId, string> = {
  'ai-tutor': 'AI Tutor',
  'notes-to-quiz': 'Notes Quiz',
  'pdf-upload': 'PDF Upload',
  flashcards: 'Flashcards',
  'mock-exams': 'Mock Exams',
  'progress-dashboard': 'Progress',
  'voice-tutor': 'Voice Tutor',
  'study-planner': 'Planner',
  'offline-mode': 'Offline',
  multilingual: 'Languages',
  'answer-checker': 'Checker',
  'group-study': 'Group Study',
  handwriting: 'Handwriting',
  'teacher-dashboard': 'Teacher',
  'parent-reports': 'Parents',
  'coding-practice': 'Coding',
  'english-speaking': 'Speaking',
  'formula-sheets': 'Formulas',
  'revision-reminders': 'Reminders',
  'accuracy-check': 'Accuracy',
  'study-streak': 'Streak',
  'answer-timer': 'Answer Timer',
  'smart-summarizer': 'Summarizer',
  'mind-map': 'Mind Map',
  'doubt-solver': 'Doubts',
  'homework-helper': 'Homework',
  'text-to-speech': 'Speech',
  'notes-generator': 'AI Notes',
  gamification: 'Achievements',
  'group-chat': 'Group Chat',
  'ai-chatbot': 'AI Chatbot',
};

interface FeatureSquircleGridProps {
  features?: FeatureMeta[];
  activeId?: string;
  onSelect: (id: FeatureId) => void;
  title?: string;
  subtitle?: string;
  compact?: boolean;
}

/**
 * Displays all 22 STUDYVERSE learning features as vibrant square-circular (squircle)
 * launcher icons at the bottom of dashboards, landing pages, and the workspace dock.
 */
export const FeatureSquircleGrid: React.FC<FeatureSquircleGridProps> = ({
  features = FEATURES,
  activeId,
  onSelect,
  title,
  subtitle,
  compact = false,
}) => {
  if (compact) {
    return (
      <div className="flex items-center gap-2.5 overflow-x-auto pb-1 pt-0.5 px-1 snap-x">
        {features.map((feat) => {
          const isActive = activeId === feat.id;
          const grad = FEATURE_SQUIRCLE_GRADIENTS[feat.id];
          return (
            <button
              key={feat.id}
              onClick={() => onSelect(feat.id)}
              title={`${feat.title} — ${feat.description}`}
              className={`group flex flex-col items-center gap-1 shrink-0 snap-start w-[58px] cursor-pointer focus-visible:outline-none ${
                isActive ? 'scale-105' : ''
              }`}
            >
              <span
                className={`sv-squircle-icon w-10 h-10 bg-gradient-to-br ${grad} shadow-md flex items-center justify-center text-white ${
                  isActive
                    ? 'ring-2 ring-offset-2 ring-[#7047EB] dark:ring-[#A78BFA] ring-offset-white dark:ring-offset-[#10152B]'
                    : 'ring-1 ring-white/30'
                }`}
              >
                <FeatureIcon name={feat.iconName} className="w-[18px] h-[18px]" />
              </span>
              <span
                className={`text-[10px] leading-tight font-semibold truncate w-full text-center ${
                  isActive
                    ? 'text-[#7047EB] dark:text-[#C4B5FD]'
                    : 'text-slate-600 dark:text-slate-300 group-hover:text-[#10152B] dark:group-hover:text-white'
                }`}
              >
                {SHORT_LABELS[feat.id]}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="rounded-3xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-5 sm:p-7 shadow-sm relative overflow-hidden">
      <div className="sv-top-stripe h-1 w-full absolute top-0 left-0 right-0" />
      {(title || subtitle) && (
        <div className="mb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            {title && (
              <h3 className="text-lg sm:text-xl font-extrabold text-[#10152B] dark:text-white tracking-tight">
                {title}
              </h3>
            )}
            {subtitle && (
              <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                {subtitle}
              </p>
            )}
          </div>
          <span className="text-xs font-bold text-[#7047EB] dark:text-[#C4B5FD] tabular-nums whitespace-nowrap shrink-0">
            {features.length} Modules Ready
          </span>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 sm:gap-4">
        {features.map((feat) => {
          const isActive = activeId === feat.id;
          const grad = FEATURE_SQUIRCLE_GRADIENTS[feat.id];
          return (
            <button
              key={feat.id}
              type="button"
              onClick={() => onSelect(feat.id)}
              title={feat.description}
              className={`group aspect-square w-full rounded-2xl p-3 sm:p-4 flex flex-col items-center justify-center gap-2.5 text-center border transition-all duration-200 cursor-pointer focus-visible:outline-none hover:-translate-y-0.5 hover:shadow-md ${
                isActive
                  ? 'border-[#7047EB] bg-[#7047EB]/8 dark:bg-[#7047EB]/20 ring-2 ring-[#7047EB]/35 shadow-sm'
                  : 'border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC]/70 dark:bg-[#0B0F21]/75 hover:border-[#7047EB]/55 hover:bg-white dark:hover:bg-[#172042]'
              }`}
            >
              <span
                className={`sv-squircle-icon w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-br ${grad} shadow-md flex items-center justify-center text-white relative shrink-0 ${
                  isActive ? 'ring-2 ring-white/70' : 'ring-1 ring-white/35 dark:ring-white/15'
                }`}
              >
                <span className="absolute inset-0 rounded-[30%] bg-white/15 opacity-0 group-hover:opacity-100 transition-opacity" />
                <FeatureIcon name={feat.iconName} className="w-6 h-6 relative z-10" />
              </span>
              <div className="w-full min-w-0">
                <div className="text-xs sm:text-[13px] font-bold leading-tight text-[#10152B] dark:text-slate-100 group-hover:text-[#7047EB] dark:group-hover:text-[#C4B5FD] transition line-clamp-2">
                  {SHORT_LABELS[feat.id]}
                </div>
                <div className="mt-1 text-[10px] font-medium text-slate-400 dark:text-slate-500 truncate">
                  {feat.category}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
