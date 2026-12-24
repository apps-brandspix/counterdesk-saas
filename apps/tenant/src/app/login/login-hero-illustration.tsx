'use client';

import React from 'react';
import styles from './login.module.css';

/**
 * Decorative flat clouds and gentle twinkling sparkles framing the ServiceCard
 * logo inside the /login hero panel.
 */
export function LoginHeroBackdrop({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 400 320"
      preserveAspectRatio="xMidYMid meet"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      {/* Soft cornflower / theme-tinted flat clouds */}
      <g fill="var(--cd-hero-backdrop-1, #4f74e8)" opacity="0.42">
        <rect x="20" y="34" width="94" height="26" rx="13" />
        <circle cx="52" cy="32" r="18" />
        <circle cx="80" cy="36" r="13" />

        <rect x="286" y="28" width="96" height="26" rx="13" />
        <circle cx="320" cy="26" r="18" />
        <circle cx="348" cy="30" r="13" />

        <rect x="28" y="248" width="92" height="24" rx="12" />
        <circle cx="62" cy="246" r="15" />

        <rect x="276" y="244" width="98" height="24" rx="12" />
        <circle cx="312" cy="242" r="15" />
      </g>

      {/* Four-point pale-tint sparkles (gentle twinkle only) */}
      <path
        d="M50 96 Q50 104 58 104 Q50 104 50 112 Q50 104 42 104 Q50 104 50 96 Z"
        fill="var(--cd-hero-backdrop-2, #8fb0ff)"
        className={styles.sparkle}
      />
      <path
        d="M350 88 Q350 97 359 97 Q350 97 350 106 Q350 97 341 97 Q350 97 350 88 Z"
        fill="#FFFDF9"
        className={`${styles.sparkle} ${styles.sparkleDelay1}`}
      />
      <path
        d="M42 204 Q42 211 49 211 Q42 211 42 218 Q42 211 35 211 Q42 211 42 204 Z"
        fill="var(--cd-hero-backdrop-2, #8fb0ff)"
        className={`${styles.sparkle} ${styles.sparkleDelay2}`}
      />
      <path
        d="M356 196 Q356 204 364 204 Q356 204 356 212 Q356 204 348 204 Q356 204 356 196 Z"
        fill="#FFFDF9"
        className={`${styles.sparkle} ${styles.sparkleDelay3}`}
      />
    </svg>
  );
}
