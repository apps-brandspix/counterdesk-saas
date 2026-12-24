'use client';

import React, { useEffect, useState } from 'react';
import { Check, Monitor, Moon, Sun } from 'lucide-react';
import {
  TENANT_THEME_PRESETS,
  type ThemeMode,
  type ThemePresetKey,
} from '@counterdesk/ui-tokens';
import { SurfaceCard } from './primitives.js';

export interface AppearanceSettingsCardProps {
  themeMode: ThemeMode;
  onThemeModeChange: (mode: ThemeMode) => void;
  selectedAccent: ThemePresetKey;
  onSelectAccent: (preset: ThemePresetKey) => void;
  canEditAccent?: boolean;
  title?: string;
  description?: string;
  footer?: React.ReactNode;
  className?: string;
}

/**
 * Shared 5-theme + Light/Dark/System Appearance selector used identically in
 * Tenant Settings (/shop) and Master Platform Config (/platform).
 */
export function AppearanceSettingsCard({
  themeMode,
  onThemeModeChange,
  selectedAccent,
  onSelectAccent,
  canEditAccent = true,
  title = 'Workspace appearance & color theme',
  description = 'Choose a workspace palette for your whole team, and switch Light or Dark mode per theme.',
  footer,
  className = '',
}: AppearanceSettingsCardProps) {
  const [systemDark, setSystemDark] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) {
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemDark(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const isDarkPreview =
    themeMode === 'dark' || (themeMode === 'system' && systemDark);

  const modeOptions: Array<{
    value: ThemeMode;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { value: 'system', label: 'System', icon: Monitor },
    { value: 'light', label: 'Light', icon: Sun },
    { value: 'dark', label: 'Dark', icon: Moon },
  ];

  return (
    <SurfaceCard className={className}>
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-[family-name:var(--cd-font-display)] text-base font-semibold text-[var(--cd-text)]">
            {title}
          </h2>
          <p className="mt-0.5 text-xs text-[var(--cd-text-muted)]">{description}</p>
        </div>

        <div
          role="radiogroup"
          aria-label="Color mode"
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--cd-border)] bg-[var(--cd-surface-muted)] p-1"
        >
          {modeOptions.map((opt) => {
            const Icon = opt.icon;
            const active = themeMode === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onThemeModeChange(opt.value)}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] ${
                  active
                    ? 'bg-[var(--cd-surface)] text-[var(--cd-text)] shadow-xs'
                    : 'text-[var(--cd-text-muted)] hover:text-[var(--cd-text)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div
        role="radiogroup"
        aria-label="Color theme preset"
        className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-5"
      >
        {TENANT_THEME_PRESETS.map((preset) => {
          const isSelected = selectedAccent === preset.key;
          const swatch = isDarkPreview ? preset.dark : preset.light;
          const gradient = `linear-gradient(135deg, ${swatch.gradientStart} 0%, ${swatch.gradientEnd} 100%)`;

          return (
            <div
              key={preset.key}
              className={`flex flex-col justify-between overflow-hidden rounded-[22px] border transition-all ${
                isSelected
                  ? 'border-[var(--cd-accent)] ring-2 ring-[var(--cd-focus-ring)]/40 shadow-[var(--cd-shadow-card)]'
                  : 'border-[var(--cd-border)] hover:border-[var(--cd-border-strong)]'
              } bg-[var(--cd-surface)]`}
            >
              <button
                type="button"
                role="radio"
                aria-checked={isSelected}
                aria-label={`${preset.label}${preset.isDefault ? ' (Default)' : ''}`}
                disabled={!canEditAccent}
                onClick={() => onSelectAccent(preset.key)}
                className="flex flex-1 flex-col p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--cd-focus-ring)] disabled:cursor-not-allowed disabled:opacity-80"
              >
                {/* Live Light / Dark Mini Preview Tile */}
                <div
                  className="mb-3 rounded-[16px] border p-2.5 shadow-inner transition-colors"
                  style={{
                    backgroundColor: swatch.bg,
                    borderColor: isDarkPreview
                      ? 'rgba(255,255,255,0.12)'
                      : 'rgba(11,27,85,0.08)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="inline-flex h-6 w-12 items-center justify-center rounded-full text-[9px] font-bold text-white"
                      style={{ backgroundImage: gradient }}
                    >
                      Card
                    </span>
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: swatch.highlight }}
                    />
                  </div>
                  <div
                    className="mt-2 rounded-[10px] px-2 py-1.5"
                    style={{
                      backgroundColor: swatch.surface,
                      color: swatch.text,
                    }}
                  >
                    <p className="truncate text-[10px] font-bold leading-tight">
                      Service Card
                    </p>
                    <div className="mt-1 flex items-center gap-1.5">
                      <span
                        className="h-1.5 flex-1 rounded-full opacity-75"
                        style={{ backgroundColor: swatch.accent }}
                      />
                      <span
                        className="h-1.5 w-5 rounded-full"
                        style={{ backgroundColor: swatch.highlight }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[var(--cd-text)]">
                      {preset.label}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-[var(--cd-text-muted)]">
                      {preset.tagline}
                    </p>
                  </div>
                  {isSelected ? (
                    <span
                      aria-hidden="true"
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white"
                      style={{ backgroundImage: gradient }}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </span>
                  ) : null}
                </div>
              </button>

              {/* Per-Theme Light / Dark Switch */}
              <div className="flex items-center justify-between gap-1 border-t border-[var(--cd-border)] bg-[var(--cd-surface-muted)]/60 px-2.5 py-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--cd-text-muted)]">
                  {preset.isDefault ? 'Default' : 'Mode'}
                </span>
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`${preset.label} Light theme`}
                    aria-pressed={isSelected && themeMode === 'light'}
                    onClick={() => {
                      if (canEditAccent) {
                        onSelectAccent(preset.key);
                      }
                      onThemeModeChange('light');
                    }}
                    className={`inline-flex min-h-[36px] items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] ${
                      isSelected && themeMode === 'light'
                        ? 'bg-[var(--cd-surface)] text-[var(--cd-text)] shadow-xs'
                        : 'text-[var(--cd-text-muted)] hover:bg-[var(--cd-surface)] hover:text-[var(--cd-text)]'
                    }`}
                  >
                    <Sun className="h-3 w-3" aria-hidden="true" />
                    <span>Light</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`${preset.label} Dark theme`}
                    aria-pressed={isSelected && themeMode === 'dark'}
                    onClick={() => {
                      if (canEditAccent) {
                        onSelectAccent(preset.key);
                      }
                      onThemeModeChange('dark');
                    }}
                    className={`inline-flex min-h-[36px] items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] ${
                      isSelected && themeMode === 'dark'
                        ? 'bg-[var(--cd-surface)] text-[var(--cd-text)] shadow-xs'
                        : 'text-[var(--cd-text-muted)] hover:bg-[var(--cd-surface)] hover:text-[var(--cd-text)]'
                    }`}
                  >
                    <Moon className="h-3 w-3" aria-hidden="true" />
                    <span>Dark</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {!canEditAccent ? (
        <p className="mt-3 text-xs text-[var(--cd-text-muted)]">
          Workspace color presets can only be changed by an administrator; Light and Dark mode apply
          instantly for your device.
        </p>
      ) : null}

      {footer ? <div className="mt-4">{footer}</div> : null}
    </SurfaceCard>
  );
}
