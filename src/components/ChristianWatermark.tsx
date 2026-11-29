import React from 'react';

interface ChristianWatermarkProps {
  variant?: 'workspace' | 'auth' | 'receipt';
}

const OpenBibleSvg: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    viewBox="0 0 160 110"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M80 28C66 18 42 15 18 22V90C42 83 66 86 80 96C94 86 118 83 142 90V22C118 15 94 18 80 28Z"
      stroke="currentColor"
      strokeWidth="3.2"
      strokeLinejoin="round"
    />
    <path d="M80 28V96" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    <path
      d="M11 30V98C39 90 65 93 80 103C95 93 121 90 149 98V30"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M31 38C45 35 58 37 68 43M31 53C45 50 58 52 68 58M31 68C45 65 58 67 68 73"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <path
      d="M129 38C115 35 102 37 92 43M129 53C115 50 102 52 92 58M129 68C115 65 102 67 92 73"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
);

const WhiteDoveSvg: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    viewBox="0 0 160 150"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M88 73C86 52 72 30 48 16C51 35 45 53 33 66C46 66 56 70 63 77C51 82 36 92 22 108C38 106 52 101 64 93C56 108 46 122 31 134C49 131 68 122 83 108C96 97 104 83 108 71C114 68 122 68 131 72C125 63 118 57 109 55C105 46 96 42 87 44C87 54 88 63 88 73Z"
      fill="white"
      fillOpacity="0.65"
      stroke="currentColor"
      strokeWidth="2.8"
      strokeLinejoin="round"
    />
    <path
      d="M128 64L141 61L131 69"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M49 33C58 43 66 54 71 67"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
);

export const ChristianWatermark: React.FC<ChristianWatermarkProps> = ({
  variant = 'workspace',
}) => {
  if (variant === 'receipt') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden select-none"
      >
        <div className="absolute -left-3 bottom-4 text-[#003B82] opacity-[0.045]">
          <OpenBibleSvg className="h-24 w-32" />
        </div>
        <div className="absolute right-3 top-24 text-[#0093B2] opacity-[0.055]">
          <WhiteDoveSvg className="h-28 w-28" />
        </div>
      </div>
    );
  }

  if (variant === 'auth') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden select-none"
      >
        <div className="absolute left-6 top-8 text-[#003B82] opacity-[0.05] sm:left-12 sm:top-12">
          <OpenBibleSvg className="h-28 w-40 sm:h-36 sm:w-52" />
        </div>
        <div className="absolute bottom-6 right-6 text-[#0093B2] opacity-[0.06] sm:bottom-12 sm:right-12">
          <WhiteDoveSvg className="h-36 w-36 sm:h-44 sm:w-44" />
        </div>
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="no-print pointer-events-none fixed inset-0 z-0 overflow-hidden select-none lg:left-64"
    >
      <div className="absolute right-6 top-20 text-[#0093B2] opacity-[0.045] hidden sm:block">
        <WhiteDoveSvg className="h-40 w-40" />
      </div>
      <div className="absolute bottom-20 right-10 text-[#003B82] opacity-[0.04] hidden sm:block lg:bottom-8">
        <OpenBibleSvg className="h-32 w-44" />
      </div>
    </div>
  );
};
