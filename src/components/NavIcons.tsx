import React, { useId } from 'react';

interface NavIconProps {
  active?: boolean;
  className?: string;
}

export const HomeNavIcon: React.FC<NavIconProps> = ({ active, className = 'w-6 h-6' }) => {
  const maskId = useId();
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      {active ? (
        <>
          <defs>
            <mask id={maskId}>
              <rect x="0" y="0" width="24" height="24" fill="white" />
              <rect x="9.5" y="15.2" width="5" height="1.8" rx="0.9" fill="black" />
            </mask>
          </defs>
          <path
            d="M4.75 9.9C4.75 9.18 5.1 8.51 5.68 8.09L10.78 4.41C11.51 3.88 12.49 3.88 13.22 4.41L18.32 8.09C18.9 8.51 19.25 9.18 19.25 9.9V17.4C19.25 18.78 18.13 19.9 16.75 19.9H7.25C5.87 19.9 4.75 18.78 4.75 17.4V9.9Z"
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
            mask={`url(#${maskId})`}
          />
        </>
      ) : (
        <path
          d="M4.75 9.9C4.75 9.18 5.1 8.51 5.68 8.09L10.78 4.41C11.51 3.88 12.49 3.88 13.22 4.41L18.32 8.09C18.9 8.51 19.25 9.18 19.25 9.9V17.4C19.25 18.78 18.13 19.9 16.75 19.9H7.25C5.87 19.9 4.75 18.78 4.75 17.4V9.9Z"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
};

export const LibraryFolderIcon: React.FC<NavIconProps> = ({ active, className = 'w-6 h-6' }) => {
  const maskId = useId();
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      {active ? (
        <>
          <defs>
            <mask id={maskId}>
              <rect x="0" y="0" width="24" height="24" fill="white" />
              <path d="M4.5 10.2H19.5" stroke="black" strokeWidth="1.6" strokeLinecap="round" />
            </mask>
          </defs>
          <path
            d="M4.5 7.5C4.5 6.12 5.62 5 7 5H9.6C10.22 5 10.82 5.25 11.26 5.69L12.31 6.74C12.75 7.18 13.35 7.43 13.97 7.43H17C18.38 7.43 19.5 8.55 19.5 9.93V16.5C19.5 17.88 18.38 19 17 19H7C5.62 19 4.5 17.88 4.5 16.5V7.5Z"
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
            mask={`url(#${maskId})`}
          />
        </>
      ) : (
        <>
          <path
            d="M4.5 7.5C4.5 6.12 5.62 5 7 5H9.6C10.22 5 10.82 5.25 11.26 5.69L12.31 6.74C12.75 7.18 13.35 7.43 13.97 7.43H17C18.38 7.43 19.5 8.55 19.5 9.93V16.5C19.5 17.88 18.38 19 17 19H7C5.62 19 4.5 17.88 4.5 16.5V7.5Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M4.5 10.2H19.5"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </>
      )}
    </svg>
  );
};

export const SearchNavIcon: React.FC<NavIconProps> = ({ active, className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle
      cx="11"
      cy="11"
      r="6.25"
      stroke="currentColor"
      strokeWidth={active ? '2.2' : '1.8'}
    />
    <path
      d="M15.8 15.8L19.5 19.5"
      stroke="currentColor"
      strokeWidth={active ? '2.2' : '1.8'}
      strokeLinecap="round"
    />
  </svg>
);

export const SettingsHexIcon: React.FC<NavIconProps> = ({ active, className = 'w-6 h-6' }) => {
  const maskId = useId();
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      {active ? (
        <>
          <defs>
            <mask id={maskId}>
              <rect x="0" y="0" width="24" height="24" fill="white" />
              <circle cx="12" cy="11.67" r="2.6" stroke="black" strokeWidth="1.8" fill="none" />
            </mask>
          </defs>
          <path
            d="M10.75 4.42C11.52 3.98 12.48 3.98 13.25 4.42L17.65 6.96C18.42 7.41 18.9 8.23 18.9 9.13V14.21C18.9 15.11 18.42 15.93 17.65 16.38L13.25 18.92C12.48 19.36 11.52 19.36 10.75 18.92L6.35 16.38C5.58 15.93 5.1 15.11 5.1 14.21V9.13C5.1 8.23 5.58 7.41 6.35 6.96L10.75 4.42Z"
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
            mask={`url(#${maskId})`}
          />
        </>
      ) : (
        <>
          <path
            d="M10.75 4.42C11.52 3.98 12.48 3.98 13.25 4.42L17.65 6.96C18.42 7.41 18.9 8.23 18.9 9.13V14.21C18.9 15.11 18.42 15.93 17.65 16.38L13.25 18.92C12.48 19.36 11.52 19.36 10.75 18.92L6.35 16.38C5.58 15.93 5.1 15.11 5.1 14.21V9.13C5.1 8.23 5.58 7.41 6.35 6.96L10.75 4.42Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="11.67" r="2.6" stroke="currentColor" strokeWidth="1.8" />
        </>
      )}
    </svg>
  );
};

export const StreamingCloudIcon: React.FC<NavIconProps> = ({ active, className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M7.4 18.5H17.2C19.3 18.5 21 16.84 21 14.8C21 12.92 19.55 11.37 17.69 11.14C17.07 8.18 14.43 6 11.3 6C7.77 6 4.9 8.83 4.8 12.34C3.48 12.91 2.6 14.22 2.6 15.72C2.6 17.26 3.85 18.5 5.4 18.5H7.4Z"
      fill={active ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
  </svg>
);
