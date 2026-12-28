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

export const StudyverseLoader: React.FC<{ message?: string; fadingOut?: boolean }> = ({
  message = 'Preparing Your Learning Universe...',
  fadingOut = false,
}) => {
  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0B0F21] text-white transition-opacity duration-500 ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      role="status"
      aria-live="polite"
    >
      <div className="relative flex items-center justify-center w-36 h-36">
        <div className="absolute inset-0 rounded-full sv-ring-glow opacity-75" />
        <div className="absolute inset-1 rounded-full sv-ring-spinner p-[4px]">
          <div className="w-full h-full rounded-full bg-[#0B0F21]" />
        </div>
        <div className="relative z-10 flex items-center justify-center rounded-3xl p-1">
          <StudyverseIcon size={72} />
        </div>
      </div>

      <div className="mt-8 text-center">
        <div className="font-display font-extrabold text-2xl tracking-tight text-white">
          STUDY<span className="sv-gradient-text">VERSE</span>
        </div>
        <p className="mt-2 text-sm text-slate-300 font-medium">{message}</p>
      </div>

      <div className="mt-5 flex items-center gap-2" aria-hidden="true">
        <span className="w-2 h-2 rounded-full bg-[#7047EB] sv-dot-1" />
        <span className="w-2 h-2 rounded-full bg-[#E83E8C] sv-dot-2" />
        <span className="w-2 h-2 rounded-full bg-[#FF914D] sv-dot-3" />
      </div>
    </div>
  );
};

export const StudyverseSpinner: React.FC<{ label?: string; size?: 'sm' | 'md' }> = ({
  label = 'Thinking...',
  size = 'md',
}) => {
  const ring = size === 'sm' ? 'w-5 h-5 p-[2px]' : 'w-8 h-8 p-[3px]';
  return (
    <div className="inline-flex items-center gap-3 text-sm font-medium text-slate-600 dark:text-slate-300">
      <span className={`relative inline-flex rounded-full sv-ring-spinner shrink-0 ${ring}`} aria-hidden="true">
        <span className="w-full h-full rounded-full bg-white dark:bg-[#131936]" />
      </span>
      <span>{label}</span>
    </div>
  );
};
