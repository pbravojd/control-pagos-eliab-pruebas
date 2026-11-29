import React, { useState } from 'react';
import { Shield } from 'lucide-react';

export const OFFICIAL_BADGE_SRC = '/assets/insignia-eliab.png';

interface OfficialBadgeProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<OfficialBadgeProps['size']>, string> = {
  xs: 'h-9 w-auto',
  sm: 'h-12 w-auto',
  md: 'h-16 w-auto',
  lg: 'h-24 w-auto',
};

export const OfficialBadge: React.FC<OfficialBadgeProps> = ({
  size = 'md',
  className = '',
}) => {
  const [imgError, setImgError] = useState(false);

  return (
    <div
      className={`inline-flex shrink-0 items-center justify-center bg-transparent ${className}`}
    >
      {!imgError ? (
        <img
          src={OFFICIAL_BADGE_SRC}
          alt="Insignia oficial I.E.P. ELIAB"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className={`${SIZE_CLASSES[size]} object-contain select-none`}
        />
      ) : (
        <Shield className="h-6 w-6 text-[#0093B2]" aria-hidden="true" />
      )}
    </div>
  );
};
