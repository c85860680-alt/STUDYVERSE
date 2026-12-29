import React, { useId } from 'react';

interface IconProps {
  size?: number;
  className?: string;
}

export const StudyverseIcon: React.FC<IconProps> = ({ size = 36, className = '' }) => {
  const uid = useId().replace(/:/g, '');
  const gradId = `svGrad_${uid}`;
  const bgId = `svBg_${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 128 128"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="12" y1="16" x2="116" y2="112" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7047EB" />
          <stop offset="35%" stopColor="#E83E8C" />
          <stop offset="68%" stopColor="#FF914D" />
          <stop offset="100%" stopColor="#3978F6" />
        </linearGradient>
        <linearGradient id={bgId} x1="0" y1="0" x2="128" y2="128" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#141B38" />
          <stop offset="100%" stopColor="#0B0F21" />
        </linearGradient>
      </defs>
      <rect width="128" height="128" rx="30" fill={`url(#${bgId})`} />
      <ellipse
        cx="64"
        cy="64"
        rx="48"
        ry="20"
        transform="rotate(-24 64 64)"
        stroke={`url(#${gradId})`}
        strokeWidth="5.5"
        strokeLinecap="round"
        strokeDasharray="190 42"
      />
      <path
        d="M64 40C53 33 38 33 27 38V86C38 81 53 81 64 89C75 81 90 81 101 86V38C90 33 75 33 64 40Z"
        fill="#10152B"
        stroke={`url(#${gradId})`}
        strokeWidth="5.5"
        strokeLinejoin="round"
      />
      <path d="M64 40V89" stroke={`url(#${gradId})`} strokeWidth="4.5" strokeLinecap="round" />
      <path d="M40 53C46 53 50 56 53 60M40 67C46 67 51 64 53 60" stroke="#A78BFA" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M88 53C82 53 78 56 75 60M88 67C82 67 77 64 75 60" stroke="#38BDF8" strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="40" cy="53" r="3" fill="#FF914D" />
      <circle cx="40" cy="67" r="3" fill="#E83E8C" />
      <circle cx="88" cy="53" r="3" fill="#3978F6" />
      <circle cx="88" cy="67" r="3" fill="#19B8A6" />
      <circle cx="64" cy="24" r="5" fill="#FF914D" />
      <circle cx="101" cy="48" r="3.5" fill="#19B8A6" />
    </svg>
  );
};

interface LogoProps {
  iconSize?: number;
  showTagline?: boolean;
  showWordmark?: boolean;
  className?: string;
}

export const StudyverseLogo: React.FC<LogoProps> = ({ iconSize = 34, showTagline = false, showWordmark = true, className = '' }) => {
  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 ${className}`}>
      <StudyverseIcon size={iconSize} className="shrink-0" />
      {showWordmark && (
        <span className="flex flex-col leading-none">
          <span className="font-display font-extrabold tracking-tight text-lg text-[#10152B] dark:text-white">
            STUDY<span className="sv-gradient-text">VERSE</span>
          </span>
          {showTagline && (
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-1">
              Learn Smarter. Achieve More.
            </span>
          )}
        </span>
      )}
    </span>
  );
};

export interface CursorClickLoaderProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  tone?: 'default' | 'light';
  className?: string;
}

/**
 * Answering / processing indicator using the STUDYVERSE logo:
 * crisp and clear for 2 seconds, then gently fading lightly invisible.
 */
export const CursorClickLoader: React.FC<CursorClickLoaderProps> = ({
  size = 'md',
  tone = 'default',
  className = '',
}) => {
  const iconSize =
    size === 'xs'
      ? 16
      : size === 'sm'
        ? 22
        : size === 'lg'
          ? 48
          : 30;

  return (
    <span
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${className}`}
      aria-hidden="true"
    >
      <StudyverseIcon
        size={iconSize}
        className={`sv-logo-answer-fade ${tone === 'light' ? 'ring-1 ring-white/50 rounded-[30%]' : ''}`}
      />
    </span>
  );
};

export const StudyverseLoader: React.FC<{ message?: string; fadingOut?: boolean }> = ({
  message = 'Preparing Your Learning Universe...',
  fadingOut = false,
}) => {
  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0B0F21] text-white transition-opacity duration-500 px-6 ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      role="status"
      aria-live="polite"
    >
      <div className="relative flex flex-col items-center w-full max-w-xs">
        <div className="flex items-center gap-4">
          <div className="relative flex items-center justify-center sv-slide-logo">
            <div className="absolute -inset-4 rounded-full bg-gradient-to-tr from-[#7047EB]/45 via-[#E83E8C]/35 to-[#19B8A6]/40 sv-entry-aura" />
            <div className="relative z-10 flex items-center justify-center rounded-2xl shadow-2xl">
              <StudyverseIcon size={58} />
            </div>
          </div>

          <div className="sv-slide-wordmark">
            <div className="font-display font-extrabold text-3xl tracking-tight text-white leading-none">
              STUDY<span className="sv-gradient-text">VERSE</span>
            </div>
          </div>
        </div>

        {/* Smooth horizontal slide ribbon */}
        <div className="mt-7 w-56 sm:w-64 h-1.5 rounded-full bg-white/10 overflow-hidden relative shadow-inner">
          <span className="sv-slide-runner absolute inset-y-0 left-0 w-2/5 rounded-full" />
        </div>

        <p className="mt-4 text-sm text-slate-300 font-medium text-center">{message}</p>
      </div>
    </div>
  );
};

export const StudyverseSpinner: React.FC<{ label?: string; size?: 'sm' | 'md'; tone?: 'default' | 'light' }> = ({
  label = 'Processing',
  size = 'md',
  tone = 'default',
}) => {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-2.5 text-sm font-medium ${
        tone === 'light' ? 'text-white' : 'text-slate-600 dark:text-slate-300'
      }`}
    >
      <CursorClickLoader size={size === 'sm' ? 'sm' : 'md'} tone={tone} />
      <span>{label}</span>
    </div>
  );
};
