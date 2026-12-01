import React from 'react';

interface TerraLogoProps {
  className?: string;
}

export const TerraLogo: React.FC<TerraLogoProps> = ({ className = 'w-8 h-8' }) => {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Protective outer shield */}
      <path
        d="M20 3L34 8.5V19.5C34 28.2 28 34.8 20 37.5C12 34.8 6 28.2 6 19.5V8.5L20 3Z"
        stroke="#00D9FF"
        strokeWidth="1.75"
        fill="#101827"
      />
      {/* Earth globe */}
      <circle cx="20" cy="20" r="8.2" stroke="#14B8A6" strokeWidth="1.5" />
      <ellipse cx="20" cy="20" rx="4.2" ry="8.2" stroke="#14B8A6" strokeWidth="1.1" />
      <line x1="11.8" y1="20" x2="28.2" y2="20" stroke="#14B8A6" strokeWidth="1.1" />
      {/* Satellite elliptical orbit */}
      <ellipse
        cx="20"
        cy="20"
        rx="13"
        ry="5.2"
        transform="rotate(-28 20 20)"
        stroke="#00D9FF"
        strokeWidth="1.35"
        strokeDasharray="2 2"
      />
      {/* Satellite node */}
      <circle cx="30.2" cy="14.2" r="2.1" fill="#00D9FF" />
    </svg>
  );
};
