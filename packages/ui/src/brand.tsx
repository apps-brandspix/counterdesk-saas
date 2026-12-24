'use client';

import React from 'react';

export type BrandTone = 'light' | 'dark' | 'burgundy';
export type BrandSize = 'sm' | 'md' | 'lg';

/**
 * Vector emblem for ServiceCard by BrandsPix.
 */
export function ServiceCardMark({
  variant = 'forest',
  className = 'h-8 w-8',
}: {
  variant?: 'forest' | 'burgundy';
  className?: string;
}) {
  const isBurgundy = variant === 'burgundy';
  const bg = isBurgundy ? '#8B1A2E' : '#0E7A58';
  const accent = isBurgundy ? '#F3D9D6' : '#FF6A2B';
  const lineTint = isBurgundy ? '#F3D9D6' : '#B7E8C0';

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <rect width="64" height="64" rx="16" fill={bg} />
      <rect x="12" y="15" width="40" height="34" rx="8" fill="#FFFDF9" />
      <rect x="18" y="22" width="16" height="5" rx="2.5" fill={accent} />
      <rect x="18" y="31" width="28" height="4" rx="2" fill={bg} fillOpacity="0.85" />
      <rect x="18" y="38" width="20" height="4" rx="2" fill={lineTint} />
      <path
        d="M44 19L45.6 22.8L49.4 24.4L45.6 26L44 29.8L42.4 26L38.6 24.4L42.4 22.8L44 19Z"
        fill={accent}
      />
    </svg>
  );
}

/**
 * Shared brand wordmark rendering "ServiceCard" in large display type
 * and "by BrandsPix" in small muted/accent text underneath.
 */
export function ServiceCardLogo({
  size = 'md',
  tone = 'light',
  showMark = true,
  realm,
  align = 'left',
  className = '',
}: {
  size?: BrandSize;
  tone?: BrandTone;
  showMark?: boolean;
  realm?: string;
  align?: 'left' | 'center';
  className?: string;
}) {
  const titleSize =
    size === 'lg'
      ? 'text-[28px] sm:text-[34px] leading-none'
      : size === 'sm'
        ? 'text-base leading-none'
        : 'text-xl leading-none';

  const bylineSize =
    size === 'lg'
      ? 'text-xs sm:text-[13px]'
      : size === 'sm'
        ? 'text-[10px]'
        : 'text-[11px]';

  const markBox =
    size === 'lg'
      ? 'h-12 w-12 rounded-[16px]'
      : size === 'sm'
        ? 'h-9 w-9 rounded-[12px]'
        : 'h-10 w-10 rounded-[14px]';

  const titleColor = tone === 'light' ? 'text-[var(--cd-text)]' : 'text-white';
  const bylineColor =
    tone === 'light'
      ? 'text-[var(--cd-text-muted)]'
      : tone === 'burgundy'
        ? 'text-[#F3D9D6]/85'
        : 'text-white/75';

  const realmClass =
    tone === 'burgundy'
      ? 'bg-white/15 text-[#F3D9D6]'
      : tone === 'dark'
        ? 'bg-white/15 text-[#B7E8C0]'
        : 'bg-[var(--cd-surface-tinted)] text-[var(--cd-accent-text)]';

  return (
    <div
      className={`inline-flex items-center gap-3 ${align === 'center' ? 'justify-center text-center' : ''} ${className}`}
    >
      {showMark ? (
        <span className={`inline-flex shrink-0 items-center justify-center overflow-hidden shadow-xs ${markBox}`}>
          <ServiceCardMark
            variant={tone === 'burgundy' ? 'burgundy' : 'forest'}
            className="h-full w-full"
          />
        </span>
      ) : null}
      <div className={`min-w-0 ${align === 'center' ? 'flex flex-col items-center' : ''}`}>
        <div className="flex items-center gap-2">
          <span
            className={`font-[family-name:var(--cd-font-display)] font-extrabold tracking-tight ${titleSize} ${titleColor}`}
          >
            ServiceCard
          </span>
          {realm ? (
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${realmClass}`}
            >
              {realm}
            </span>
          ) : null}
        </div>
        <span
          className={`mt-0.5 block font-medium tracking-wide ${bylineSize} ${bylineColor}`}
        >
          by BrandsPix
        </span>
      </div>
    </div>
  );
}
