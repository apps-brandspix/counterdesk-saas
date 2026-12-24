'use client';

import React, { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowRight, Plus, Search, Star, X, Zap } from 'lucide-react';
import { EmptyDeskIllustration } from './illustrations.js';

export type ButtonVariant =
  | 'primary'
  | 'orange'
  | 'forest'
  | 'burgundy'
  | 'charcoal'
  | 'secondary'
  | 'ghost'
  | 'danger';

/**
 * Animated numeric readout with prefers-reduced-motion safety.
 * Renders the target value on SSR so static checks see real content immediately.
 */
export function AnimatedNumber({
  value,
  formatter,
  className = '',
}: {
  value: number;
  formatter?: (n: number) => string;
  className?: string;
}) {
  const [display, setDisplay] = useState<number>(value);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced || !Number.isFinite(value) || value === 0) {
      setDisplay(value);
      return;
    }
    let frame = 0;
    const duration = 520;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(value * eased));
      if (progress < 1) {
        frame = window.requestAnimationFrame(tick);
      }
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [value]);

  return (
    <span className={`tabular-nums ${className}`}>
      {formatter ? formatter(display) : display.toLocaleString()}
    </span>
  );
}

/**
 * Tactile full-pill CTA button (Ref 2 orange pill + white circular arrow, Ref 1 charcoal pill, Ref 3 burgundy pill).
 */
export function PillButton({
  variant = 'orange',
  withArrow = false,
  className = '',
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  withArrow?: boolean;
}) {
  const base =
    'inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-full px-5 py-2.5 text-sm font-semibold tracking-tight transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0';

  const variants: Record<ButtonVariant, string> = {
    orange:
      'bg-[var(--cd-cta)] text-[var(--cd-cta-fg)] shadow-[var(--cd-shadow-orange)] hover:bg-[var(--cd-cta-hover)]',
    primary:
      'bg-[image:var(--cd-brand-gradient)] text-[var(--cd-accent-fg)] shadow-[var(--cd-shadow-card)] hover:brightness-110',
    forest:
      'bg-[var(--cd-accent)] text-white shadow-[var(--cd-shadow-card)] hover:bg-[var(--cd-accent-hover)]',
    burgundy:
      'bg-[var(--cd-accent)] text-white shadow-[var(--cd-shadow-card)] hover:bg-[var(--cd-accent-hover)]',
    charcoal:
      'bg-[var(--cd-brand-deep)] text-white shadow-[var(--cd-shadow-card)] hover:opacity-90',
    secondary:
      'border border-[var(--cd-border-strong)] bg-[var(--cd-surface)] text-[var(--cd-text)] shadow-[var(--cd-shadow-card)] hover:bg-[var(--cd-surface-muted)]',
    ghost:
      'text-[var(--cd-text-muted)] hover:bg-[var(--cd-surface-muted)] hover:text-[var(--cd-text)]',
    danger:
      'border border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] text-[var(--cd-status-red-fg)] hover:opacity-90',
  };

  const arrowBadgeColor =
    variant === 'orange'
      ? 'bg-white text-[var(--cd-cta)]'
      : variant === 'primary' || variant === 'forest' || variant === 'burgundy' || variant === 'charcoal'
        ? 'bg-white text-[var(--cd-brand-deep)]'
        : 'bg-[var(--cd-brand-deep)] text-white';

  return (
    <button
      className={`${base} ${variants[variant]} ${withArrow ? 'pr-2' : ''} ${className}`}
      {...props}
    >
      <span className="inline-flex items-center gap-2 whitespace-nowrap">{children}</span>
      {withArrow ? (
        <span
          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full shadow-sm transition-transform group-hover:translate-x-0.5 ${arrowBadgeColor}`}
        >
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </span>
      ) : null}
    </button>
  );
}

export const Button = PillButton;

/**
 * Round white glass icon button (Ref 1 & Ref 2 top header icon bubbles).
 */
export function IconButton({
  label,
  className = '',
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      className={`inline-flex h-12 w-12 min-h-[48px] min-w-[48px] items-center justify-center rounded-full border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)]/95 text-[var(--cd-text)] shadow-[var(--cd-shadow-card)] backdrop-blur-md transition-all hover:-translate-y-0.5 hover:bg-[var(--cd-surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

/**
 * Tilted editorial ribbon label tag (Ref 3 "Welcome To" skewed badge).
 */
export function TiltedLabelTag({
  children,
  tone = 'dark',
  className = '',
}: {
  children: React.ReactNode;
  tone?: 'dark' | 'burgundy' | 'orange' | 'mint' | 'blush';
  className?: string;
}) {
  const styles: Record<NonNullable<typeof tone>, string> = {
    dark: 'bg-[var(--cd-brand-deep)] text-white',
    burgundy: 'bg-[var(--cd-accent)] text-white',
    orange: 'bg-[var(--cd-cta)] text-white',
    mint: 'bg-[var(--cd-surface-sage)] text-[var(--cd-accent-soft-fg)]',
    blush: 'bg-[var(--cd-surface-sage)] text-[var(--cd-accent-soft-fg)]',
  };
  return (
    <span
      className={`inline-flex -rotate-2 items-center gap-1.5 rounded-[14px] px-4 py-1.5 text-xs font-bold uppercase tracking-[0.12em] shadow-[var(--cd-shadow-card)] ${styles[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

/**
 * Editorial 4-point sparkle divider (Ref 3).
 */
export function SparkleDivider({
  label,
  className = '',
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <span className="h-[1.5px] flex-1 rounded-full bg-[var(--cd-border-strong)]" aria-hidden="true" />
      <span className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--cd-text-muted)]">
        <span aria-hidden="true" className="cd-sparkle text-sm text-[var(--cd-orange-text)]">
          ✦
        </span>
        {label ? <span>{label}</span> : null}
        <span aria-hidden="true" className="cd-sparkle text-xs text-[var(--cd-accent-text)]">
          ✦
        </span>
      </span>
      <span className="h-[1.5px] flex-1 rounded-full bg-[var(--cd-border-strong)]" aria-hidden="true" />
    </div>
  );
}

/**
 * Floating glass callout chip with optional thin leader line (Ref 1 middle screen).
 */
export function GlassChip({
  children,
  leader = false,
  leaderDirection = 'down',
  className = '',
}: {
  children: React.ReactNode;
  leader?: boolean;
  leaderDirection?: 'down' | 'up';
  className?: string;
}) {
  return (
    <div className={`inline-flex flex-col items-center ${className}`}>
      {leader && leaderDirection === 'up' ? (
        <div className="flex flex-col items-center" aria-hidden="true">
          <span className="h-2 w-2 rounded-full bg-white shadow" />
          <span className="h-6 w-[1.5px] bg-white/80" />
        </div>
      ) : null}
      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/60 bg-white/88 px-3.5 py-1.5 text-xs font-bold text-[#1D1F1E] shadow-[0_12px_28px_rgba(0,0,0,0.16)] backdrop-blur-md">
        {children}
      </span>
      {leader && leaderDirection === 'down' ? (
        <div className="flex flex-col items-center" aria-hidden="true">
          <span className="h-6 w-[1.5px] bg-white/80" />
          <span className="h-2 w-2 rounded-full bg-white shadow" />
        </div>
      ) : null}
    </div>
  );
}

/**
 * Stacked circular avatar cluster + optional "+" counter badge (Ref 2 "98K+" pattern).
 */
export function AvatarStack({
  names,
  extraLabel,
  headline,
  caption,
  dark = false,
}: {
  names: string[];
  extraLabel?: string;
  headline?: string;
  caption?: string;
  dark?: boolean;
}) {
  const palette = [
    'bg-[var(--cd-highlight-subtle)] text-[var(--cd-highlight-text)]',
    'bg-[var(--cd-surface-sage)] text-[var(--cd-accent-soft-fg)]',
    'bg-[var(--cd-accent-subtle)] text-[var(--cd-accent-text)]',
    'bg-[var(--cd-surface)] text-[var(--cd-text)]',
  ];
  return (
    <div className="flex flex-wrap items-center gap-3">
      {headline ? (
        <span
          className={`font-[family-name:var(--cd-font-display)] text-3xl font-extrabold tracking-tight tabular-nums ${
            dark ? 'text-white' : 'text-[var(--cd-text)]'
          }`}
        >
          {headline}
        </span>
      ) : null}
      <div className="flex items-center -space-x-2.5">
        {names.slice(0, 4).map((n, idx) => {
          const initials = n
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((w) => w[0]?.toUpperCase() ?? '')
            .join('');
          return (
            <span
              key={`${n}-${idx}`}
              title={n}
              className={`inline-flex h-10 w-10 items-center justify-center rounded-full border-2 text-xs font-bold shadow-sm ${
                dark ? 'border-[var(--cd-brand-deep)]' : 'border-white'
              } ${palette[idx % palette.length]}`}
            >
              {initials || '?'}
            </span>
          );
        })}
        {extraLabel ? (
          <span
            className={`inline-flex h-10 min-w-10 items-center justify-center rounded-full border-2 px-2 text-xs font-bold shadow-sm ${
              dark
                ? 'border-[var(--cd-brand-deep)] bg-[var(--cd-cta)] text-white'
                : 'border-white bg-[var(--cd-accent)] text-white'
            }`}
          >
            {extraLabel}
          </span>
        ) : null}
      </div>
      {caption ? (
        <p className={`text-xs font-medium ${dark ? 'text-white/80' : 'text-[var(--cd-text-muted)]'}`}>
          {caption}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Oversized star-rating badge (Ref 2 "4.6 ★").
 */
export function RatingBadge({
  score,
  caption,
  dark = false,
}: {
  score: string;
  caption?: string;
  dark?: boolean;
}) {
  return (
    <div className="inline-flex flex-col">
      <div className="inline-flex items-center gap-2">
        <span
          className={`font-[family-name:var(--cd-font-display)] text-3xl font-extrabold tracking-tight tabular-nums ${
            dark ? 'text-white' : 'text-[var(--cd-text)]'
          }`}
        >
          {score}
        </span>
        <Star className="h-6 w-6 fill-[#FF6A2B] text-[#FF6A2B]" aria-hidden="true" />
      </div>
      {caption ? (
        <span className={`mt-0.5 text-xs ${dark ? 'text-white/75' : 'text-[var(--cd-text-muted)]'}`}>
          {caption}
        </span>
      ) : null}
    </div>
  );
}

/**
 * Ref 2 OverlapHeroCard: deep forest, mint, or burgundy layered card where an illustration
 * can overlap and peek across the top or bottom border.
 */
export function OverlapHeroCard({
  tone = 'mint',
  peekContent,
  peekPosition = 'top',
  className = '',
  children,
}: {
  tone?: 'mint' | 'forest' | 'burgundy' | 'blush';
  peekContent?: React.ReactNode;
  peekPosition?: 'top' | 'bottom';
  className?: string;
  children: React.ReactNode;
}) {
  const tones: Record<NonNullable<typeof tone>, string> = {
    mint: 'bg-[var(--cd-surface-tinted)] text-[var(--cd-text)] border border-[var(--cd-border)]',
    forest: 'bg-[image:var(--cd-brand-gradient)] text-white',
    burgundy: 'bg-[image:var(--cd-brand-gradient)] text-white',
    blush: 'bg-[var(--cd-surface-tinted)] text-[var(--cd-text)] border border-[var(--cd-border)]',
  };
  return (
    <div
      className={`relative overflow-visible rounded-[var(--cd-radius-xl)] p-6 shadow-[var(--cd-shadow-float)] ${tones[tone]} ${
        peekPosition === 'top' && peekContent ? 'mt-16 pt-20' : ''
      } ${peekPosition === 'bottom' && peekContent ? 'mb-12 pb-16' : ''} ${className}`}
    >
      {peekContent ? (
        <div
          className={`pointer-events-none absolute left-1/2 -translate-x-1/2 ${
            peekPosition === 'top' ? '-top-20' : '-bottom-14'
          }`}
        >
          {peekContent}
        </div>
      ) : null}
      {children}
    </div>
  );
}

/**
 * Ref 1 soft list card: round avatar/thumbnail on left, title + meta, big bold number on right,
 * small orange sub-text ("35% of goal"), and optional bottom mini-metrics + action icon.
 */
export function ListCard({
  leading,
  title,
  subtitle,
  metric,
  metricSublabel,
  footer,
  action,
  className = '',
  onClick,
}: {
  leading?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  metric?: React.ReactNode;
  metricSublabel?: React.ReactNode;
  footer?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      className={`cd-hover-lift flex w-full flex-col gap-3 rounded-[var(--cd-radius-lg)] border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] p-4 text-left shadow-[var(--cd-shadow-card)] sm:p-5 ${
        onClick
          ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]'
          : ''
      } ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-3.5">
          {leading ? <div className="shrink-0">{leading}</div> : null}
          <div className="min-w-0 flex-1">
            <div className="truncate font-[family-name:var(--cd-font-display)] text-base font-bold text-[var(--cd-text)]">
              {title}
            </div>
            {subtitle ? (
              <div className="mt-0.5 truncate text-xs text-[var(--cd-text-muted)]">{subtitle}</div>
            ) : null}
          </div>
        </div>
        {(metric !== undefined || metricSublabel) && (
          <div className="shrink-0 text-right">
            {metric !== undefined ? (
              <div className="font-[family-name:var(--cd-font-display)] text-xl font-extrabold tracking-tight tabular-nums text-[var(--cd-text)] sm:text-2xl">
                {metric}
              </div>
            ) : null}
            {metricSublabel ? (
              <div className="mt-0.5 text-[11px] font-semibold text-[var(--cd-highlight-text)]">
                {metricSublabel}
              </div>
            ) : null}
          </div>
        )}
      </div>

      {(footer || action) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--cd-border)]/70 pt-3">
          <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--cd-text-muted)]">
            {footer}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
      )}
    </Tag>
  );
}

/**
 * Ref 2 crisp white rounded tile card with tiny "+" / action circle in top-right corner.
 */
export function TileCard({
  cornerAction,
  cornerLabel = 'Open',
  onCornerClick,
  tone = 'default',
  className = '',
  children,
}: {
  cornerAction?: React.ReactNode;
  cornerLabel?: string;
  onCornerClick?: () => void;
  tone?: 'default' | 'mint' | 'peach' | 'blush';
  className?: string;
  children: React.ReactNode;
}) {
  const tones: Record<NonNullable<typeof tone>, string> = {
    default: 'bg-[var(--cd-surface)] text-[var(--cd-text)] border-[var(--cd-card-border,var(--cd-border))]',
    mint: 'bg-[var(--cd-surface-sage)] text-[var(--cd-sage-fg)] border-transparent',
    peach: 'bg-[var(--cd-surface-peach)] text-[var(--cd-text)] border-transparent',
    blush: 'bg-[var(--cd-blush)] text-[#5C0E1D] border-transparent',
  };
  return (
    <div
      className={`cd-hover-lift relative rounded-[var(--cd-radius-lg)] border p-5 shadow-[var(--cd-shadow-card)] ${tones[tone]} ${className}`}
    >
      {cornerAction ? (
        <div className="absolute right-4 top-4">{cornerAction}</div>
      ) : onCornerClick ? (
        <button
          type="button"
          aria-label={cornerLabel}
          onClick={onCornerClick}
          className="absolute right-3.5 top-3.5 inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--cd-surface-muted)] text-[var(--cd-text)] transition-colors hover:bg-[var(--cd-orange)] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
      ) : null}
      {children}
    </div>
  );
}

export type PillTone = 'green' | 'amber' | 'red' | 'blue' | 'grey';

export function StatusPill({ tone, children }: { tone: PillTone; children: React.ReactNode }) {
  const styles: Record<PillTone, string> = {
    green: 'bg-[var(--cd-status-green-bg)] text-[var(--cd-status-green-fg)]',
    amber: 'bg-[var(--cd-status-amber-bg)] text-[var(--cd-status-amber-fg)]',
    red: 'bg-[var(--cd-status-red-bg)] text-[var(--cd-status-red-fg)]',
    blue: 'bg-[var(--cd-status-blue-bg)] text-[var(--cd-status-blue-fg)]',
    grey: 'bg-[var(--cd-status-grey-bg)] text-[var(--cd-status-grey-fg)]',
  };

  return (
    <span
      className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${styles[tone]}`}
    >
      {children}
    </span>
  );
}

export type SurfaceTone = 'default' | 'tinted' | 'sage' | 'warm' | 'peach' | 'blush' | 'dark';

export function SurfaceCard({
  tone = 'default',
  className = '',
  children,
}: {
  tone?: SurfaceTone;
  className?: string;
  children: React.ReactNode;
}) {
  const tones: Record<SurfaceTone, string> = {
    default:
      'border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] text-[var(--cd-text)]',
    tinted:
      'border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface-tinted)] text-[var(--cd-text)]',
    sage: 'border-transparent bg-[var(--cd-surface-sage)] text-[var(--cd-sage-fg)]',
    warm: 'border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface-warm)] text-[var(--cd-text)]',
    peach: 'border-transparent bg-[var(--cd-surface-peach)] text-[var(--cd-text)]',
    blush: 'border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface-tinted)] text-[var(--cd-text)]',
    dark: 'border-white/10 bg-[image:var(--cd-brand-gradient)] text-white',
  };
  return (
    <div
      className={`rounded-[var(--cd-radius-lg)] border p-5 shadow-[var(--cd-shadow-card)] sm:p-6 ${tones[tone]} ${className}`}
    >
      {children}
    </div>
  );
}

export function StatTile({
  label,
  value,
  sublabel,
  tone = 'default',
  className = '',
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  tone?: SurfaceTone;
  className?: string;
}) {
  const isDark = tone === 'dark';
  return (
    <SurfaceCard tone={tone} className={`cd-hover-lift min-w-0 p-5 ${className}`}>
      <p
        className={`text-[11px] font-bold uppercase tracking-[0.12em] ${
          isDark ? 'text-white/75' : 'text-[var(--cd-text-muted)]'
        }`}
      >
        {label}
      </p>
      <p
        className={`mt-2 truncate font-[family-name:var(--cd-font-display)] text-3xl font-extrabold tracking-tight tabular-nums sm:text-[34px] ${
          isDark ? 'text-white' : 'text-[var(--cd-text)]'
        }`}
      >
        {typeof value === 'number' ? <AnimatedNumber value={value} /> : value}
      </p>
      {sublabel ? (
        <p
          className={`mt-1.5 text-xs font-semibold ${
            isDark ? 'text-[var(--cd-accent-soft)]' : 'text-[var(--cd-highlight-text)]'
          }`}
        >
          {sublabel}
        </p>
      ) : null}
    </SurfaceCard>
  );
}

export function Avatar({
  name,
  size = 'md',
  tone = 'mint',
}: {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'mint' | 'peach' | 'blush';
}) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const initials =
    words.length === 0
      ? '?'
      : words.length === 1
        ? (words[0] ?? '').slice(0, 2).toUpperCase()
        : `${(words[0] ?? '')[0] ?? ''}${(words[1] ?? '')[0] ?? ''}`.toUpperCase();
  const sizes = {
    sm: 'h-8 w-8 text-[11px]',
    md: 'h-11 w-11 text-xs',
    lg: 'h-14 w-14 text-sm',
  };
  const tones = {
    mint: 'bg-[var(--cd-accent-subtle)] text-[var(--cd-accent-text)]',
    peach: 'bg-[var(--cd-highlight-subtle)] text-[var(--cd-highlight-text)]',
    blush: 'bg-[var(--cd-accent-subtle)] text-[var(--cd-accent-text)]',
  };
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold ${sizes[size]} ${tones[tone]}`}
    >
      {initials}
    </span>
  );
}

export function Input({
  className = '',
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`min-h-[48px] w-full rounded-[var(--cd-radius-md)] border border-[var(--cd-border-strong)] bg-[var(--cd-surface)]/95 px-4 text-sm text-[var(--cd-text)] shadow-xs backdrop-blur-sm transition-colors placeholder:text-[var(--cd-text-muted)] focus:border-[var(--cd-accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] ${className}`}
      {...props}
    />
  );
}

export function Select({
  className = '',
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={`min-h-[48px] w-full rounded-[var(--cd-radius-md)] border border-[var(--cd-border-strong)] bg-[var(--cd-surface)]/95 px-4 text-sm text-[var(--cd-text)] shadow-xs transition-colors focus:border-[var(--cd-accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] ${className}`}
      {...props}
    >
      {children}
    </select>
  );
}

export function Banner({
  tone = 'info',
  children,
  action,
}: {
  tone?: 'info' | 'warning' | 'danger' | 'success';
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  const styles: Record<'info' | 'warning' | 'danger' | 'success', string> = {
    info: 'border-[var(--cd-status-blue-fg)]/30 bg-[var(--cd-status-blue-bg)] text-[var(--cd-status-blue-fg)]',
    warning:
      'border-[var(--cd-status-amber-fg)]/30 bg-[var(--cd-status-amber-bg)] text-[var(--cd-status-amber-fg)]',
    danger:
      'border-[var(--cd-status-red-fg)]/30 bg-[var(--cd-status-red-bg)] text-[var(--cd-status-red-fg)]',
    success:
      'border-[var(--cd-status-green-fg)]/30 bg-[var(--cd-status-green-bg)] text-[var(--cd-status-green-fg)]',
  };
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      aria-live="polite"
      className={`flex flex-wrap items-center justify-between gap-3 rounded-[var(--cd-radius-md)] border px-4 py-3 text-sm shadow-[var(--cd-shadow-card)] ${styles[tone]}`}
    >
      <div>{children}</div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <Banner
      tone="danger"
      action={
        onRetry ? (
          <PillButton variant="secondary" onClick={onRetry} className="min-h-[40px] px-4 text-xs">
            Retry
          </PillButton>
        ) : undefined
      }
    >
      {message}
    </Banner>
  );
}

/**
 * On-brand EmptyState with custom vector illustration (Ref 2/3 warmth, never grey boxes).
 */
export function EmptyState({
  title,
  description,
  action,
  brand = 'forest',
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  brand?: 'forest' | 'burgundy';
}) {
  return (
    <SurfaceCard
      tone={brand === 'burgundy' ? 'blush' : 'tinted'}
      className="flex flex-col items-center gap-4 px-6 py-10 text-center"
    >
      <EmptyDeskIllustration variant={brand} className="h-28 w-40" />
      <div className="max-w-md">
        <h3 className="font-[family-name:var(--cd-font-display)] text-xl font-bold text-[var(--cd-text)]">
          {title}
        </h3>
        <p className="mt-1.5 text-sm text-[var(--cd-text-muted)]">{description}</p>
      </div>
      {action ? <div className="mt-1">{action}</div> : null}
    </SurfaceCard>
  );
}

export function ForbiddenState({
  message,
  action,
}: {
  message?: string;
  action?: React.ReactNode;
}) {
  return (
    <SurfaceCard tone="warm" className="py-10 text-center">
      <div className="mx-auto max-w-md">
        <TiltedLabelTag tone="orange">No access</TiltedLabelTag>
        <h2 className="mt-3 font-[family-name:var(--cd-font-display)] text-xl font-bold text-[var(--cd-text)]">
          No access
        </h2>
        <p className="mt-1.5 text-sm text-[var(--cd-text-muted)]">
          {message ?? 'Your current role does not have permission to view this page.'}
        </p>
        {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
      </div>
    </SurfaceCard>
  );
}

export function LoadingRows({ count = 4 }: { count?: number }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
    >
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className={`flex h-40 animate-pulse flex-col justify-between rounded-[var(--cd-radius-lg)] border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] p-5 shadow-[var(--cd-shadow-card)] ${
            i === 0 ? 'sm:col-span-2 lg:col-span-2 bg-[var(--cd-surface-warm)]' : ''
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-[var(--cd-surface-tinted)]" />
              <div className="h-4 w-28 rounded-full bg-[var(--cd-surface-muted)]" />
            </div>
            <div className="h-6 w-16 rounded-full bg-[var(--cd-highlight-subtle)]" />
          </div>
          <div className="space-y-2">
            <div className="h-5 w-3/5 rounded-full bg-[var(--cd-surface-muted)]" />
            <div className="h-3 w-2/5 rounded-full bg-[var(--cd-surface-muted)]" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function UsageBar({
  label,
  used,
  limit,
}: {
  label: string;
  used: number;
  limit: number | null;
}) {
  const pct = limit && limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const toneClass =
    limit && used >= limit
      ? 'bg-[var(--cd-status-red-fg)]'
      : limit && pct >= 80
        ? 'bg-[var(--cd-orange)]'
        : 'bg-[var(--cd-accent)]';
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-[var(--cd-text)]">{label}</span>
        <span className="font-mono font-bold tabular-nums text-[var(--cd-text-muted)]">
          {used} / {limit ?? '∞'}
        </span>
      </div>
      {limit ? (
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--cd-surface-muted)]">
          <div
            className={`h-full rounded-full transition-all duration-500 ${toneClass}`}
            style={{ width: `${pct}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}

export function SegmentedProgress({
  currentStep,
  totalSteps = 5,
}: {
  currentStep: number;
  totalSteps?: number;
}) {
  return (
    <div
      role="progressbar"
      aria-valuenow={currentStep}
      aria-valuemin={0}
      aria-valuemax={totalSteps}
      className="flex gap-1.5"
      aria-label={`Step ${currentStep} of ${totalSteps}`}
    >
      {Array.from({ length: totalSteps }).map((_, idx) => (
        <span
          key={idx}
          className={`h-2 flex-1 rounded-full transition-colors ${
            idx < currentStep ? 'bg-[var(--cd-orange)]' : 'bg-[var(--cd-surface-muted)]'
          }`}
        />
      ))}
    </div>
  );
}

export function SyncStatusLine({
  status,
  pendingCount = 0,
}: {
  status: 'synced' | 'syncing' | 'offline';
  pendingCount?: number;
}) {
  const label =
    status === 'offline'
      ? `Offline${pendingCount > 0 ? ` (${pendingCount} waiting)` : ''}`
      : status === 'syncing'
        ? 'Syncing...'
        : 'Synced';
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--cd-surface-muted)] px-2.5 py-1 text-xs font-medium text-[var(--cd-text)]">
      <span
        className={`h-2 w-2 rounded-full ${
          status === 'offline'
            ? 'bg-[var(--cd-status-amber-fg)]'
            : status === 'syncing'
              ? 'bg-[var(--cd-status-blue-fg)]'
              : 'bg-[var(--cd-status-green-fg)]'
        }`}
      />
      {label}
    </span>
  );
}

export function ModalDialog({
  open,
  title,
  size = 'md',
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  size?: 'md' | 'lg';
  onClose: () => void;
  children: React.ReactNode;
}) {
  const maxWidthClass = size === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-lg';
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          onClose();
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--cd-brand-deep)]/55 backdrop-blur-xs" />
        <Dialog.Content
          aria-describedby={undefined}
          className={`fixed inset-x-0 bottom-0 z-50 max-h-[90dvh] w-full overflow-y-auto rounded-t-[32px] border border-[var(--cd-border)] bg-[var(--cd-surface)] p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-[var(--cd-shadow-float)] focus:outline-none sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[32px] sm:pb-6 ${maxWidthClass}`}
        >
          <div className="mb-5 flex items-center justify-between border-b border-[var(--cd-border)] pb-3.5">
            <Dialog.Title className="font-[family-name:var(--cd-font-display)] text-lg font-bold text-[var(--cd-text)]">
              {title}
            </Dialog.Title>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close dialog"
                className="inline-flex h-12 w-12 min-h-[48px] min-w-[48px] items-center justify-center rounded-full bg-[var(--cd-surface-muted)] text-[var(--cd-text)] transition-colors hover:bg-[var(--cd-orange)] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
              >
                <X className="h-5 w-5" />
              </button>
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  loading = false,
  disabled = false,
  onConfirm,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'primary' | 'danger';
  loading?: boolean;
  disabled?: boolean;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
  children?: React.ReactNode;
}) {
  return (
    <ModalDialog open={open} title={title} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-[var(--cd-text-muted)]">{description}</p>
        {children}
        <div className="flex flex-wrap justify-end gap-2">
          <PillButton type="button" variant="secondary" disabled={loading} onClick={onClose}>
            {cancelLabel}
          </PillButton>
          <PillButton
            type="button"
            variant={variant === 'primary' ? 'orange' : 'danger'}
            disabled={loading || disabled}
            onClick={() => void onConfirm()}
          >
            {loading ? 'Working...' : confirmLabel}
          </PillButton>
        </div>
      </div>
    </ModalDialog>
  );
}

/**
 * Ref 1 SegmentedArcGauge: semi-circular arc made of chunky rounded "pill blobs"
 * that animate in sequentially, with a center bolt icon, count-up display figure, and orange sub-caption.
 */
export function SegmentedArcGauge({
  value,
  max,
  displayValue,
  eyebrow,
  label,
  sublabel,
  segments = 11,
  tone = 'highlight',
  onDark = false,
}: {
  value: number;
  max: number;
  displayValue?: string | number;
  eyebrow?: string;
  label: string;
  sublabel?: string;
  segments?: number;
  tone?: 'accent' | 'highlight';
  onDark?: boolean;
}) {
  const safeMax = Math.max(1, max);
  const clamped = Math.max(0, Math.min(value, safeMax));
  const filledCount = Math.round((clamped / safeMax) * segments);
  const activeColor = tone === 'highlight' ? 'var(--cd-highlight)' : 'var(--cd-accent)';

  const cx = 120;
  const cy = 116;
  const rMid = 84;
  const totalSpanDeg = 196;
  const startOffset = -8;
  const stepDeg = totalSpanDeg / segments;

  return (
    <div
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-label={`${label}: ${displayValue ?? value} of ${max}`}
      className="relative mx-auto flex w-full max-w-[270px] flex-col items-center"
    >
      <svg viewBox="0 0 240 138" className="w-full overflow-visible" aria-hidden="true">
        {Array.from({ length: segments }).map((_, idx) => {
          const midDeg = startOffset + idx * stepDeg + stepDeg / 2;
          const angleRad = ((180 - midDeg) * Math.PI) / 180;
          const x = cx + rMid * Math.cos(angleRad);
          const y = cy - rMid * Math.sin(angleRad);
          const rotDeg = midDeg - 90;
          const active = idx < filledCount;
          return (
            <rect
              key={idx}
              x={x - 10.5}
              y={y - 18}
              width={21}
              height={36}
              rx={10.5}
              ry={10.5}
              transform={`rotate(${rotDeg.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})`}
              className="cd-gauge-segment"
              style={{ '--cd-seg-idx': idx } as React.CSSProperties}
              fill={
                active
                  ? activeColor
                  : onDark
                    ? 'rgba(255,255,255,0.14)'
                    : 'var(--cd-surface-muted)'
              }
            />
          );
        })}
      </svg>
      <div className="-mt-16 flex flex-col items-center text-center">
        <span
          className={`mb-1 inline-flex h-7 w-7 items-center justify-center rounded-full ${
            onDark
              ? 'bg-white/15 text-[var(--cd-accent-soft)]'
              : tone === 'highlight'
                ? 'bg-[var(--cd-highlight-subtle)] text-[var(--cd-highlight-text)]'
                : 'bg-[var(--cd-accent-subtle)] text-[var(--cd-accent-text)]'
          }`}
        >
          <Zap className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
        </span>
        {eyebrow ? (
          <span
            className={`text-xs font-semibold ${
              onDark ? 'text-white/75' : 'text-[var(--cd-text-muted)]'
            }`}
          >
            {eyebrow}
          </span>
        ) : null}
        <span
          className={`mt-0.5 font-[family-name:var(--cd-font-display)] text-4xl font-extrabold tracking-tight tabular-nums ${
            onDark ? 'text-white' : 'text-[var(--cd-text)]'
          }`}
        >
          {typeof displayValue === 'number' ? <AnimatedNumber value={displayValue} /> : displayValue ?? value}
        </span>
        <span
          className={`mt-1 text-xs font-bold ${
            onDark
              ? 'text-[var(--cd-accent-soft)]'
              : tone === 'highlight'
                ? 'text-[var(--cd-highlight-text)]'
                : 'text-[var(--cd-accent-text)]'
          }`}
        >
          {label}
        </span>
        {sublabel ? (
          <span
            className={`mt-0.5 text-[11px] font-medium ${
              onDark ? 'text-white/70' : 'text-[var(--cd-text-muted)]'
            }`}
          >
            {sublabel}
          </span>
        ) : null}
      </div>
    </div>
  );
}

export const RadialSegmentedGauge = SegmentedArcGauge;

/**
 * Full-width subtle quick-add pill strip placed under hero metrics (Ref 1).
 */
export function QuickActionBar({
  label,
  onClick,
  className = '',
}: {
  label: string;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[22px] bg-[var(--cd-surface-muted)] px-4 text-sm font-bold text-[var(--cd-text)] transition-all hover:-translate-y-0.5 hover:bg-[var(--cd-surface-tinted)] hover:text-[var(--cd-accent-text)] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] ${className}`}
    >
      <Plus className="h-4 w-4" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

/**
 * Pill search input paired with optional circular trailing action buttons.
 */
export function PillSearchBar({
  value,
  onChange,
  placeholder,
  ariaLabel,
  actions,
  className = '',
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel: string;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <div className="relative flex-1">
        <Search
          className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cd-text-muted)]"
          aria-hidden="true"
        />
        <input
          type="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-label={ariaLabel}
          className="min-h-[52px] w-full rounded-full border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] pl-11 pr-4 text-sm text-[var(--cd-text)] shadow-[var(--cd-shadow-card)] transition-colors placeholder:text-[var(--cd-text-muted)] focus:border-[var(--cd-accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
        />
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export interface FilterChipOption<T extends string = string> {
  key: T;
  label: string;
  count?: number;
  icon?: React.ReactNode;
}

/**
 * Touch-friendly horizontal filter rail: squircle icon tiles (Ref 1 Screen 3) or sleek pills.
 */
export function FilterChipRail<T extends string>({
  options,
  value,
  onChange,
  ariaLabel = 'Filter options',
}: {
  options: Array<FilterChipOption<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
}) {
  const hasIcons = options.some((opt) => Boolean(opt.icon));

  if (hasIcons) {
    return (
      <div
        role="group"
        aria-label={ariaLabel}
        className="-mx-1 flex items-start gap-3 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
      >
        {options.map((opt) => {
          const active = opt.key === value;
          return (
            <button
              key={opt.key}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(opt.key)}
              className="group flex min-w-[72px] shrink-0 flex-col items-center gap-1.5 focus-visible:outline-none"
            >
              <span
                className={`relative inline-flex h-14 w-14 items-center justify-center rounded-[20px] border shadow-[var(--cd-shadow-card)] transition-all group-focus-visible:ring-2 group-focus-visible:ring-[var(--cd-focus-ring)] ${
                  active
                    ? 'border-[var(--cd-orange)] bg-[var(--cd-orange)] text-[#1D1F1E] shadow-[var(--cd-shadow-orange)]'
                    : 'border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] text-[var(--cd-text)] group-hover:-translate-y-0.5'
                }`}
              >
                {opt.icon}
                {typeof opt.count === 'number' ? (
                  <span
                    className={`absolute -right-1.5 -top-1.5 inline-flex min-w-[22px] items-center justify-center rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums shadow-sm ${
                      active
                        ? 'bg-[var(--cd-charcoal)] text-white'
                        : 'bg-[var(--cd-surface-tinted)] text-[var(--cd-accent-text)]'
                    }`}
                  >
                    {opt.count}
                  </span>
                ) : null}
              </span>
              <span
                className={`max-w-[80px] truncate text-[11px] font-semibold ${
                  active ? 'text-[var(--cd-text)]' : 'text-[var(--cd-text-muted)]'
                }`}
              >
                {opt.label}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="-mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
    >
      {options.map((opt) => {
        const active = opt.key === value;
        return (
          <button
            key={opt.key}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.key)}
            className={`inline-flex min-h-[48px] shrink-0 items-center gap-2 rounded-full border px-4 text-xs font-semibold shadow-[var(--cd-shadow-card)] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] ${
              active
                ? 'border-[var(--cd-accent)] bg-[var(--cd-accent)] text-[var(--cd-accent-fg)]'
                : 'border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] text-[var(--cd-text-muted)] hover:-translate-y-0.5 hover:text-[var(--cd-text)]'
            }`}
          >
            <span>{opt.label}</span>
            {typeof opt.count === 'number' ? (
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[11px] tabular-nums ${
                  active
                    ? 'bg-white/20 text-white'
                    : 'bg-[var(--cd-surface-muted)] text-[var(--cd-text-muted)]'
                }`}
              >
                {opt.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export function SplitSpecPanel({
  spec,
  children,
}: {
  spec: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[360px_1fr] xl:grid-cols-[390px_1fr]">
      <div className="lg:sticky lg:top-6 lg:self-start">{spec}</div>
      <div className="flex min-w-0 flex-col gap-5">{children}</div>
    </div>
  );
}

export interface DockNavItem {
  key: string;
  label: string;
  icon: React.ReactNode;
  active?: boolean;
  onClick?: () => void;
  renderLink?: (className: string, children: React.ReactNode) => React.ReactNode;
}

/**
 * Ref 1/2 Floating Charcoal Dock Navigation:
 * - Mobile: bottom floating charcoal pill bar with active orange rounded-square highlight
 * - Desktop: floating left charcoal dock with generous margin & whitespace
 */
export function DockNav({
  items,
  header,
  footer,
  collapsed = false,
  ariaLabel = 'Primary navigation',
  className = '',
}: {
  items: DockNavItem[];
  header?: React.ReactNode;
  footer?: React.ReactNode;
  collapsed?: boolean;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <aside
      className={`flex flex-col justify-between rounded-[32px] border border-[var(--cd-rail-border)] bg-[var(--cd-rail-bg)] p-3 text-[var(--cd-rail-fg)] shadow-[var(--cd-shadow-float)] transition-[width] duration-200 ${
        collapsed ? 'w-[80px]' : 'w-[80px] lg:w-[252px]'
      } ${className}`}
    >
      <div className="flex min-h-0 flex-1 flex-col">
        {header ? <div className="mb-3 border-b border-[var(--cd-rail-border)] pb-3">{header}</div> : null}
        <nav aria-label={ariaLabel} className="flex flex-1 flex-col gap-1.5 overflow-y-auto pr-0.5">
          {items.map((item) => {
            const cls = `group flex min-h-[48px] items-center gap-3 rounded-[20px] px-2.5 text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] ${
              collapsed ? 'justify-center' : 'justify-center lg:justify-start'
            } ${
              item.active
                ? 'bg-white/12 text-white'
                : 'text-[var(--cd-rail-muted)] hover:bg-white/8 hover:text-white'
            }`;
            const content = (
              <>
                <span
                  className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[15px] transition-all ${
                    item.active
                      ? 'bg-[var(--cd-orange)] text-[#1D1F1E] shadow-[0_8px_18px_rgba(255,106,43,0.45)]'
                      : 'bg-white/6 text-current group-hover:bg-white/12'
                  }`}
                >
                  {item.icon}
                </span>
                <span className={`truncate ${collapsed ? 'sr-only' : 'sr-only lg:not-sr-only'}`}>
                  {item.label}
                </span>
              </>
            );
            if (item.renderLink) {
              return <React.Fragment key={item.key}>{item.renderLink(cls, content)}</React.Fragment>;
            }
            return (
              <button key={item.key} type="button" onClick={item.onClick} className={cls} title={item.label}>
                {content}
              </button>
            );
          })}
        </nav>
      </div>
      {footer ? <div className="mt-3 border-t border-[var(--cd-rail-border)] pt-3">{footer}</div> : null}
    </aside>
  );
}
