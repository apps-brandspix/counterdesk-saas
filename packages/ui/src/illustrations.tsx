'use client';

import React from 'react';

/**
 * Custom editorial vector artwork of a friendly counter-desk mascot / hands
 * holding a glowing service card & smartphone, designed to peek over card edges (Ref 2).
 */
export function CounterHeroPeekIllustration({
  variant = 'forest',
  className = '',
}: {
  variant?: 'forest' | 'burgundy';
  className?: string;
}) {
  const accent = variant === 'burgundy' ? 'var(--cd-accent)' : 'var(--cd-accent)';
  const soft = 'var(--cd-accent-soft, #8FB0FF)';
  const warm = 'var(--cd-highlight, #4F74E8)';
  const orange = 'var(--cd-cta, #1B3A9A)';

  return (
    <svg
      viewBox="0 0 280 210"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      {/* Ambient floating shapes */}
      <circle cx="48" cy="64" r="24" fill={soft} fillOpacity="0.32" />
      <circle cx="236" cy="52" r="18" fill={warm} fillOpacity="0.38" />

      {/* Sparkle stars (Ref 3) */}
      <path
        d="M32 106L35 98L38 106L46 109L38 112L35 120L32 112L24 109L32 106Z"
        fill={warm}
      />
      <path
        d="M244 96L246.5 89L249 96L256 98.5L249 101L246.5 108L244 101L237 98.5L244 96Z"
        fill={soft}
      />

      {/* Tilted floating desk tablet / service card character */}
      <g transform="translate(64 16)">
        {/* Shadow */}
        <ellipse cx="76" cy="170" rx="58" ry="12" fill="#000" fillOpacity="0.18" />

        {/* Main rounded device / service card */}
        <rect
          x="18"
          y="16"
          width="116"
          height="146"
          rx="28"
          fill="#FFFDF9"
          stroke={accent}
          strokeWidth="5"
        />
        {/* Header mint / blush band inside device */}
        <rect x="30" y="28" width="92" height="44" rx="16" fill={soft} />
        {/* Friendly eyes & smile on the card (Ref 2 warm character charm) */}
        <circle cx="62" cy="48" r="4.5" fill="#1D1F1E" />
        <circle cx="90" cy="48" r="4.5" fill="#1D1F1E" />
        <circle cx="63.5" cy="46.5" r="1.5" fill="#FFFDF9" />
        <circle cx="91.5" cy="46.5" r="1.5" fill="#FFFDF9" />
        <path
          d="M68 58C71.5 62.5 80.5 62.5 84 58"
          stroke="#1D1F1E"
          strokeWidth="3"
          strokeLinecap="round"
        />

        {/* Mini segmented gauge bars */}
        <rect x="34" y="84" width="38" height="10" rx="5" fill={orange} />
        <rect x="76" y="84" width="22" height="10" rx="5" fill={warm} />
        <rect x="102" y="84" width="16" height="10" rx="5" fill="#E6DFD3" />

        {/* Mini list lines */}
        <rect x="34" y="106" width="84" height="18" rx="9" fill="#F6F1E9" />
        <circle cx="46" cy="115" r="5" fill={accent} />
        <rect x="57" y="112" width="46" height="6" rx="3" fill="#1D1F1E" fillOpacity="0.22" />

        {/* Orange WhatsApp/CTA badge */}
        <rect x="34" y="132" width="84" height="18" rx="9" fill={orange} />
        <circle cx="109" cy="141" r="6" fill="#FFFDF9" />
        <path
          d="M107 141H111M111 141L109.5 139.5M111 141L109.5 142.5"
          stroke={orange}
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>

      {/* Peeking hands/paws gripping the bottom edge of the card (Ref 2 signature overlap!) */}
      <g>
        <rect
          x="52"
          y="156"
          width="38"
          height="34"
          rx="18"
          fill="#FFCEA8"
          stroke="#1D1F1E"
          strokeWidth="3.5"
        />
        <line x1="65" y1="162" x2="65" y2="174" stroke="#1D1F1E" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="77" y1="162" x2="77" y2="174" stroke="#1D1F1E" strokeWidth="2.5" strokeLinecap="round" />
      </g>
      <g>
        <rect
          x="190"
          y="156"
          width="38"
          height="34"
          rx="18"
          fill="#FFCEA8"
          stroke="#1D1F1E"
          strokeWidth="3.5"
        />
        <line x1="203" y1="162" x2="203" y2="174" stroke="#1D1F1E" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="215" y1="162" x2="215" y2="174" stroke="#1D1F1E" strokeWidth="2.5" strokeLinecap="round" />
      </g>
    </svg>
  );
}

/**
 * Custom editorial empty-state illustration — never a grey box.
 */
export function EmptyDeskIllustration({
  variant = 'forest',
  className = '',
}: {
  variant?: 'forest' | 'burgundy';
  className?: string;
}) {
  const primary = variant === 'burgundy' ? 'var(--cd-accent)' : 'var(--cd-accent)';
  const tint = 'var(--cd-accent-soft, #8FB0FF)';
  const glow = 'var(--cd-highlight, #4F74E8)';
  const cta = 'var(--cd-cta, #1B3A9A)';

  return (
    <svg
      viewBox="0 0 180 130"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <ellipse cx="90" cy="114" rx="58" ry="9" fill={primary} fillOpacity="0.1" />
      <rect x="34" y="26" width="112" height="78" rx="24" fill={tint} fillOpacity="0.45" />
      <rect
        x="48"
        y="16"
        width="84"
        height="82"
        rx="20"
        fill="var(--cd-surface, #FFFFFF)"
        stroke={primary}
        strokeWidth="3"
      />
      <rect x="62" y="34" width="56" height="10" rx="5" fill={primary} fillOpacity="0.22" />
      <rect x="62" y="52" width="40" height="8" rx="4" fill={glow} fillOpacity="0.55" />
      <circle cx="122" cy="80" r="14" fill={cta} />
      <path
        d="M122 74V86M116 80H128"
        stroke="#FFFFFF"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M24 38L26 32L28 38L34 40L28 42L26 48L24 42L18 40L24 38Z"
        fill={glow}
      />
      <path
        d="M154 24L156 18L158 24L164 26L158 28L156 34L154 28L148 26L154 24Z"
        fill={primary}
      />
    </svg>
  );
}
