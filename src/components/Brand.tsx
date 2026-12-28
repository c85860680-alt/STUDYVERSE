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
 * Smooth clickable-style loading indicator featuring an animated mouse pointer
 * pressing a softly glowing target button with expanding circular click ripples.
 */
export const CursorClickLoader: React.FC<CursorClickLoaderProps> = ({
  size = 'md',
  tone = 'default',
  className = '',
}) => {
  const cfg =
    size === 'xs'
      ? { box: 'w-4 h-4', btn: 'w-2.5 h-2.5', ripple: 'w-2.5 h-2.5', cursor: 11, pos: 'top-[4px] left-[4px]', border: 'border-[1.25px]' }
      : size === 'sm'
        ? { box: 'w-6 h-6', btn: 'w-4 h-3', ripple: 'w-3.5 h-3.5', cursor: 13, pos: 'top-[6px] left-[7px]', border: 'border-[1.5px]' }
        : size === 'lg'
          ? { box: 'w-28 h-20', btn: 'w-24 h-12', ripple: 'w-12 h-12', cursor: 28, pos: 'top-[30px] left-[48px]', border: 'border-2' }
          : { box: 'w-9 h-8', btn: 'w-7 h-5', ripple: 'w-5 h-5', cursor: 16, pos: 'top-[10px] left-[14px]', border: 'border-[1.75px]' };

  const isLight = tone === 'light';
  const targetSurface = isLight
    ? 'bg-white/25 border border-white/60'
    : 'bg-gradient-to-br from-[#7047EB]/18 via-[#E83E8C]/14 to-[#19B8A6]/18 border border-[#7047EB]/45 dark:border-[#A78BFA]/55';
  const pointerFill = isLight ? '#FFFFFF' : '#10152B';
  const pointerStroke = isLight ? '#7047EB' : '#FFFFFF';
  const rippleA = isLight ? 'border-white/90' : 'border-[#7047EB] dark:border-[#C4B5FD]';
  const rippleB = isLight ? 'border-white/60' : 'border-[#E83E8C] dark:border-[#F9A8D4]';

  return (
    <span
      className={`relative inline-flex items-center justify-center shrink-0 overflow-visible select-none ${cfg.box} ${className}`}
      aria-hidden="true"
    >
      {/* Subtle glowing button target */}
      <span
        className={`sv-click-target relative rounded-lg flex items-center justify-center ${cfg.btn} ${targetSurface}`}
      >
        {size === 'lg' ? (
          <span className="h-2 w-12 rounded-full sv-click-bar-shimmer opacity-90" />
        ) : size === 'md' ? (
          <span className="h-1 w-3.5 rounded-full sv-click-bar-shimmer opacity-90" />
        ) : null}
      </span>

      {/* Dual expanding circular click ripples anchored at click contact point */}
      <span
        className={`sv-click-ripple pointer-events-none absolute top-1/2 left-1/2 rounded-full ${cfg.ripple} ${cfg.border} ${rippleA}`}
      />
      <span
        className={`sv-click-ripple-echo pointer-events-none absolute top-1/2 left-1/2 rounded-full ${cfg.ripple} ${cfg.border} ${rippleB}`}
      />

      {/* Animated mouse pointer clicking the target */}
      <svg
        width={cfg.cursor}
        height={cfg.cursor}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`sv-cursor-actor pointer-events-none absolute ${cfg.pos} drop-shadow-[0_2px_6px_rgba(112,71,235,0.45)]`}
      >
        <path
          d="M5.5 3.2L18.8 11.4C19.6 11.9 19.3 13.2 18.3 13.4L12.7 14.3L10.3 19.5C9.9 20.4 8.6 20.3 8.3 19.4L4.2 4.6C3.9 3.6 4.7 2.7 5.5 3.2Z"
          fill={pointerFill}
          stroke={pointerStroke}
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
      </svg>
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
      <div className="relative flex flex-col items-center">
        <div className="relative flex items-center justify-center">
          <div className="absolute -inset-6 rounded-full bg-gradient-to-tr from-[#7047EB]/45 via-[#E83E8C]/35 to-[#19B8A6]/40 sv-click-aura" />
          <div className="relative z-10 flex items-center justify-center rounded-3xl p-1 shadow-2xl">
            <StudyverseIcon size={68} />
          </div>
        </div>

        {/* Interactive clickable-style button + animated mouse pointer ripple */}
        <div className="mt-7 relative flex items-center justify-center">
          <div className="sv-click-target relative rounded-2xl px-6 py-3 bg-white/8 border border-white/20 backdrop-blur-md flex items-center gap-2.5 shadow-xl">
            <span className="h-2.5 w-2.5 rounded-full bg-gradient-to-r from-[#19B8A6] to-[#3978F6]" />
            <span className="text-xs sm:text-sm font-bold tracking-wide text-white/95">
              Launching Workspace
            </span>
          </div>

          <span className="sv-click-ripple pointer-events-none absolute top-1/2 left-1/2 w-12 h-12 rounded-full border-2 border-[#A78BFA]" />
          <span className="sv-click-ripple-echo pointer-events-none absolute top-1/2 left-1/2 w-12 h-12 rounded-full border-2 border-[#E83E8C]" />

          <svg
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="sv-cursor-actor pointer-events-none absolute top-[22px] left-[58%] drop-shadow-[0_4px_12px_rgba(232,62,140,0.65)]"
            aria-hidden="true"
          >
            <path
              d="M5.5 3.2L18.8 11.4C19.6 11.9 19.3 13.2 18.3 13.4L12.7 14.3L10.3 19.5C9.9 20.4 8.6 20.3 8.3 19.4L4.2 4.6C3.9 3.6 4.7 2.7 5.5 3.2Z"
              fill="#FFFFFF"
              stroke="#7047EB"
              strokeWidth="1.75"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        <div className="mt-7 text-center">
          <div className="font-display font-extrabold text-2xl tracking-tight text-white">
            STUDY<span className="sv-gradient-text">VERSE</span>
          </div>
          <p className="mt-2 text-sm text-slate-300 font-medium">{message}</p>
        </div>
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
