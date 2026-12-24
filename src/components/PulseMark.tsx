import React from 'react';

interface PulseMarkProps {
  className?: string;
}

export const PulseMark: React.FC<PulseMarkProps> = ({ className = 'w-6 h-6' }) => (
  <svg
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect width="32" height="32" rx="8" fill="#E54855" />
    <path
      d="M7 16H11.5L14 10.5L17.5 21.5L20.5 16H25"
      stroke="#FFFFFF"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
