import React from 'react';

export const MELODIC_LOGO_HD = '/src/assets/images/melodic_logo_hd_1798055501443.jpg';
export const MELODIC_LOGO_MINI = '/src/assets/images/melodic_logo_mini_1798055501369.jpg';

interface MelodicBrandMarkProps {
  className?: string;
  variant?: 'mini' | 'hd';
  alt?: string;
}

export const MelodicBrandMark: React.FC<MelodicBrandMarkProps> = ({
  className = 'w-9 h-9 rounded-xl',
  variant = 'mini',
  alt = 'Melodic',
}) => {
  return (
    <img
      src={variant === 'hd' ? MELODIC_LOGO_HD : MELODIC_LOGO_MINI}
      alt={alt}
      referrerPolicy="no-referrer"
      decoding="async"
      draggable={false}
      className={`object-cover select-none ${className}`}
    />
  );
};
