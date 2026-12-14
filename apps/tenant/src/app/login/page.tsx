'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  MessageCircle,
  Scissors,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Stethoscope,
  Store,
  Wrench,
} from 'lucide-react';
import {
  AvatarStack,
  CounterHeroPeekIllustration,
  GlassChip,
  OverlapHeroCard,
  PillButton,
  RatingBadge,
  SegmentedArcGauge,
  SegmentedProgress,
  SparkleDivider,
  TileCard,
  TiltedLabelTag,
} from '@counterdesk/ui';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { getHomeRouteForRole } from '../../lib/role-routing';
import { ErrorBanner, Input } from '../../components/ui/primitives';

const OTP_LENGTH = 6;

type LoginAccountType = 'owner' | 'employee';

interface AccountCardConfig {
  id: 'owner' | 'employee' | 'admin';
  eyebrow: string;
  title: string;
  description: string;
  tags: string[];
  cta: string;
  href: string;
  external?: boolean;
  icon: React.ComponentType<{ className?: string }>;
}

const ACCOUNT_CARDS: AccountCardConfig[] = [
  {
    id: 'owner',
    eyebrow: 'Business Admin',
    title: 'Shop Owner',
    description: 'Manage your business, appointments, customers, employees and payments.',
    tags: ['Revenue', 'Team & RBAC', 'Billing'],
    cta: 'Continue as Shop Owner',
    href: '/login?type=owner',
    icon: Store,
  },
  {
    id: 'employee',
    eyebrow: 'Daily Counter & Floor',
    title: 'Employee / Technician',
    description: 'View assigned work, update service cards and manage your daily activities.',
    tags: ['Today Desk', 'Service Cards', 'WhatsApp'],
    cta: 'Continue as Employee',
    href: '/login?type=employee',
    icon: Wrench,
  },
  {
    id: 'admin',
    eyebrow: 'Platform Governance',
    title: 'Master Admin',
    description:
      'Manage businesses, platform users, subscriptions, plans and platform settings.',
    tags: ['TOTP MFA', 'Subscriptions', 'Audit'],
    cta: 'Continue as Admin',
    href: '/admin/login',
    external: true,
    icon: ShieldCheck,
  },
];

const SUPPORTED_PRESETS = [
  {
    label: 'Mobile repair',
    prefix: 'RC-1001',
    staff: 'Technician · Warranty',
    icon: Smartphone,
    tone: 'mint' as const,
  },
  {
    label: 'Hospitals & clinics',
    prefix: 'PC-1001',
    staff: 'Doctor · Visits tracking',
    icon: Stethoscope,
    tone: 'default' as const,
  },
  {
    label: 'Beauty parlours',
    prefix: 'SC-1001',
    staff: 'Stylist · Follow-up visits',
    icon: Scissors,
    tone: 'peach' as const,
  },
];

function AccountSelectionWelcome() {
  const { me, logout } = useAuth();
  const [signingOut, setSigningOut] = useState(false);

  return (
    <div className="min-h-[100dvh] overflow-x-hidden bg-[var(--cd-cream)] text-[var(--cd-charcoal)] dark:bg-[#0D1511] dark:text-[#F3EFE8]">
      {/* =========================================================
          DEEP FOREST GREEN STAGE HERO (Ref 2 stage + Ref 3 mosaic & tilted tag + Ref 1 gauge)
         ========================================================= */}
      <section className="relative overflow-hidden bg-[#06301D] bg-[radial-gradient(circle_at_15%_12%,rgba(183,232,192,0.18),transparent_42%),radial-gradient(circle_at_88%_18%,rgba(255,106,43,0.18),transparent_38%)] text-white">
        <div className="mx-auto max-w-[1440px] px-5 pb-16 pt-6 sm:px-10 lg:px-14 lg:pb-20 lg:pt-8">
          {/* Top Glass Pill Header (Ref 2 round white glass icons + Ref 3 pill nav) */}
          <nav
            aria-label="Workspace overview"
            className="flex flex-wrap items-center justify-between gap-3"
          >
            <div className="inline-flex items-center gap-3 rounded-full border border-white/15 bg-white/10 px-3.5 py-2 backdrop-blur-md">
              <span
                aria-hidden="true"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#B7E8C0] font-[family-name:var(--cd-font-display)] text-sm font-extrabold text-[#06301D]"
              >
                CD
              </span>
              <div className="pr-1">
                <span className="block font-[family-name:var(--cd-font-display)] text-sm font-extrabold leading-none text-white">
                  Counter Desk
                </span>
                <span className="mt-0.5 block text-[11px] font-medium text-[#B7E8C0]">
                  Repair · Clinics · Parlours
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <span className="hidden items-center gap-1.5 rounded-full bg-white/12 px-4 py-2.5 text-xs font-semibold text-white/90 backdrop-blur-md md:inline-flex">
                <Sparkles className="h-3.5 w-3.5 text-[#FF9A6B]" aria-hidden="true" />
                14-day Growth trial
              </span>
              <Link
                href="/setup"
                className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-white px-5 text-xs font-bold uppercase tracking-wider text-[#06301D] shadow-lg transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A2B]"
              >
                <span>Create workspace</span>
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#FF6A2B] text-white">
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </Link>
            </div>
          </nav>

          {me ? (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-[26px] border border-white/15 bg-white/10 px-5 py-3.5 text-xs text-white backdrop-blur-md">
              <span>
                Signed in as <strong>{me.user.name}</strong> ({me.role}). Choose a card below to
                switch accounts or resume your workspace.
              </span>
              <div className="flex items-center gap-2">
                <Link
                  href={getHomeRouteForRole(me.role)}
                  className="inline-flex min-h-[44px] items-center rounded-full bg-[#B7E8C0] px-4 font-bold text-[#06301D] hover:opacity-95"
                >
                  Open {me.role} workspace
                </Link>
                <button
                  type="button"
                  disabled={signingOut}
                  onClick={() => {
                    setSigningOut(true);
                    void logout().finally(() => setSigningOut(false));
                  }}
                  className="inline-flex min-h-[44px] items-center rounded-full border border-white/25 px-4 font-semibold text-white hover:bg-white/10"
                >
                  {signingOut ? 'Signing out...' : 'Sign out'}
                </button>
              </div>
            </div>
          ) : null}

          {/* Main Stage Grid: Left Oversized Editorial Copy + Right Overlapping Mint Card & Tilted Mosaic */}
          <div className="mt-10 grid grid-cols-1 items-center gap-10 lg:mt-12 lg:grid-cols-[1.05fr_0.95fr]">
            <div className="cd-animate-in">
              <TiltedLabelTag tone="mint">Welcome To</TiltedLabelTag>
              <h1 className="mt-5 font-[family-name:var(--cd-font-display)] text-4xl font-extrabold leading-[0.98] tracking-[-0.03em] text-white sm:text-6xl lg:text-[64px]">
                Welcome to{' '}
                <em className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[#B7E8C0]">
                  Counter
                </em>{' '}
                Desk
              </h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-white/85 sm:text-lg">
                One platform. Everything your business needs.
              </p>
              <p className="mt-1.5 max-w-xl text-sm text-white/70">
                Appointments, service cards, WhatsApp updates, and live team sync.
              </p>

              {/* Ref 2 Orange Pill CTA with white circular arrow + secondary link */}
              <div className="mt-7 flex flex-wrap items-center gap-3.5">
                <Link
                  href="/login?type=owner"
                  className="inline-flex min-h-[54px] items-center gap-3 rounded-full bg-[var(--cd-cta)] pl-6 pr-2 text-sm font-bold text-white shadow-[0_16px_36px_rgba(255,106,43,0.45)] transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A2B]"
                >
                  <span>Start as Shop Owner</span>
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white text-[var(--cd-cta)]">
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </span>
                </Link>
                <Link
                  href="/login?type=employee"
                  className="inline-flex min-h-[54px] items-center gap-2 rounded-full border border-white/25 bg-white/10 px-6 text-sm font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/18 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A2B]"
                >
                  <span>Employee sign in</span>
                </Link>
              </div>

              {/* Ref 2 "98K+" AvatarStack + "4.8 ★" RatingBadge */}
              <div className="mt-9 flex flex-wrap items-center gap-8 border-t border-white/12 pt-7">
                <AvatarStack
                  dark
                  headline="14K+"
                  names={['Sri Mobile', 'City Care', 'Aura Salon', 'Metro Fix']}
                  extraLabel="+"
                  caption="Appointments & cards tracked daily"
                />
                <RatingBadge score="4.9" caption="Trusted by counter teams" dark />
              </div>
            </div>

            {/* Right Visual Stage: Ref 2 Overlapping Hero Card + Ref 3 Tilted Screen Mosaic + Ref 1 Gauge & Glass Chips */}
            <div className="relative mx-auto w-full max-w-[540px] pt-8 lg:pt-6">
              {/* Floating Glass Callout Chips with thin leader lines (Ref 1 middle screen) */}
              <div className="pointer-events-none relative z-20 mb-2 hidden items-end justify-between px-4 sm:flex">
                <GlassChip leader leaderDirection="down">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#0B4D2E]" aria-hidden="true" />
                  RC-1042 Ready
                </GlassChip>
                <GlassChip leader leaderDirection="down">
                  <MessageCircle className="h-3.5 w-3.5 text-[#D44507]" aria-hidden="true" />
                  WhatsApp opened
                </GlassChip>
              </div>

              {/* Tilted Perspective Background Mosaic Cards (Ref 3) */}
              <div className="relative">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -left-4 top-6 hidden w-48 -rotate-6 rounded-[28px] bg-[#F6F1E9] p-3.5 text-[#1D1F1E] shadow-[0_24px_50px_rgba(0,0,0,0.4)] sm:block"
                >
                  <div className="flex items-center justify-between text-[10px] font-bold">
                    <span className="rounded-full bg-[#FFE8DC] px-2 py-0.5 text-[#B83B08]">
                      Today
                    </span>
                    <span className="font-mono text-[#0B4D2E]">92%</span>
                  </div>
                  <div className="mt-2 scale-90">
                    <SegmentedArcGauge
                      value={16}
                      max={18}
                      displayValue="16/18"
                      label="Jobs done"
                      tone="highlight"
                    />
                  </div>
                </div>

                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-4 bottom-6 hidden w-48 rotate-6 rounded-[28px] bg-[#F3D9D6] p-4 text-[#5C0E1D] shadow-[0_24px_50px_rgba(0,0,0,0.4)] sm:block"
                >
                  <span className="inline-block -rotate-2 rounded-lg bg-[#8B1A2E] px-2 py-0.5 text-[9px] font-bold uppercase text-white">
                    Governance
                  </span>
                  <p className="mt-2 font-[family-name:var(--cd-font-display)] text-lg font-extrabold">
                    MRR ₹1.42L
                  </p>
                  <p className="text-[10px] font-semibold text-[#8B1A2E]">
                    TOTP MFA · Multi-tenant RLS
                  </p>
                </div>

                {/* Central Ref 2 OverlapHeroCard with character/card illustration peeking over the top edge */}
                <OverlapHeroCard
                  tone="mint"
                  className="relative z-10 mx-auto max-w-[390px]"
                  peekContent={
                    <CounterHeroPeekIllustration className="cd-float-slow h-44 w-60 drop-shadow-[0_18px_28px_rgba(0,0,0,0.28)]" />
                  }
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-[#06301D] px-3 py-1 text-[11px] font-bold text-white">
                      Sri Mobile Care
                    </span>
                    <span className="rounded-full bg-white/85 px-3 py-1 font-mono text-[11px] font-bold text-[#06301D]">
                      Live Sync
                    </span>
                  </div>
                  <div className="mt-4 rounded-[24px] bg-[#FFFDF9] p-4 text-[#1D1F1E] shadow-sm">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs font-bold text-[#5C5A55]">Today&apos;s Counter</p>
                        <p className="font-[family-name:var(--cd-font-display)] text-2xl font-extrabold">
                          ₹18,450
                        </p>
                      </div>
                      <span className="rounded-full bg-[#FFE8DC] px-3 py-1 text-xs font-bold text-[#B83B08]">
                        78% of goal
                      </span>
                    </div>
                    <div className="mt-3">
                      <SegmentedProgress currentStep={4} totalSteps={5} />
                    </div>
                  </div>
                </OverlapHeroCard>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================
          ROLE PICKER SECTION (Ref 2 mint/white tiles + Ref 3 editorial header & burgundy admin preview)
         ========================================================= */}
      <main className="mx-auto max-w-[1440px] px-5 py-12 sm:px-10 lg:px-14">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <TiltedLabelTag tone="orange">Choose your workspace</TiltedLabelTag>
            <h2 className="mt-3 font-[family-name:var(--cd-font-display)] text-3xl font-extrabold tracking-tight text-[var(--cd-text)] sm:text-4xl">
              Step into your{' '}
              <span className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[var(--cd-accent-text)]">
                role-scoped
              </span>{' '}
              desk
            </h2>
          </div>
          <p className="max-w-md text-sm text-[var(--cd-text-muted)]">
            Choose how you want to sign in.
          </p>
        </div>

        <section
          aria-label="Account sign-in options"
          className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-3"
        >
          {ACCOUNT_CARDS.map((card, idx) => {
            const Icon = card.icon;
            const isOwnerCard = card.id === 'owner';
            const isAdminCard = card.id === 'admin';

            const cardSurface = isOwnerCard
              ? 'bg-[var(--cd-mint)] text-[#06301D] border-transparent dark:bg-[#173E2B] dark:text-white'
              : isAdminCard
                ? 'bg-[#5C0E1D] text-white border-transparent'
                : 'bg-[var(--cd-surface)] text-[var(--cd-text)] border-[var(--cd-card-border,var(--cd-border))]';

            const eyebrowClass = isOwnerCard
              ? 'text-[#0B4D2E] dark:text-[#B7E8C0]'
              : isAdminCard
                ? 'text-[#F3D9D6]'
                : 'text-[var(--cd-orange-text)]';

            const descClass = isOwnerCard
              ? 'text-[#0B4D2E]/90 dark:text-white/80'
              : isAdminCard
                ? 'text-white/80'
                : 'text-[var(--cd-text-muted)]';

            const tagClass = isOwnerCard
              ? 'bg-white/75 text-[#06301D] dark:bg-white/12 dark:text-white'
              : isAdminCard
                ? 'bg-white/12 text-[#F3D9D6]'
                : 'bg-[var(--cd-surface-muted)] text-[var(--cd-text)]';

            const ctaClass = isOwnerCard
              ? 'inline-flex min-h-[50px] w-full items-center justify-between gap-2 rounded-full bg-[var(--cd-cta)] pl-5 pr-2 text-xs font-bold text-white shadow-[var(--cd-shadow-orange)] transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A2B]'
              : isAdminCard
                ? 'inline-flex min-h-[50px] w-full items-center justify-between gap-2 rounded-full bg-[#F3D9D6] pl-5 pr-2 text-xs font-bold text-[#5C0E1D] transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A2B]'
                : 'inline-flex min-h-[50px] w-full items-center justify-between gap-2 rounded-full bg-[var(--cd-charcoal)] pl-5 pr-2 text-xs font-bold text-white transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A2B]';

            const badgeClass = isOwnerCard
              ? 'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[var(--cd-cta)]'
              : isAdminCard
                ? 'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#8B1A2E] text-white'
                : 'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#FF6A2B] text-[#1D1F1E]';

            return (
              <article
                key={card.id}
                style={{ '--cd-stagger': idx } as React.CSSProperties}
                className={`cd-animate-in cd-hover-lift relative flex h-full flex-col justify-between rounded-[32px] border p-6 shadow-[var(--cd-shadow-float)] ${cardSurface}`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <span
                      className={`inline-flex h-12 w-12 items-center justify-center rounded-[18px] ${
                        isOwnerCard
                          ? 'bg-[#06301D] text-[#B7E8C0]'
                          : isAdminCard
                            ? 'bg-[#8B1A2E] text-[#F3D9D6]'
                            : 'bg-[var(--cd-surface-peach)] text-[var(--cd-orange-text)]'
                      }`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>

                    {isOwnerCard ? (
                      <span className="rounded-full bg-white/80 px-3 py-1 font-mono text-[11px] font-bold text-[#06301D]">
                        +24% today
                      </span>
                    ) : isAdminCard ? (
                      <span className="rounded-full bg-[#8B1A2E] px-3 py-1 font-mono text-[10px] font-bold text-[#F3D9D6]">
                        TOTP · MFA
                      </span>
                    ) : (
                      <span className="rounded-full bg-[var(--cd-surface-tinted)] px-3 py-1 text-[11px] font-bold text-[var(--cd-accent-text)]">
                        4/5 stages
                      </span>
                    )}
                  </div>

                  <p className={`mt-5 text-[11px] font-bold uppercase tracking-[0.14em] ${eyebrowClass}`}>
                    {card.eyebrow}
                  </p>
                  <h3 className="mt-1 font-[family-name:var(--cd-font-display)] text-2xl font-extrabold">
                    {card.title}
                  </h3>
                  <p className={`mt-2 text-sm leading-relaxed ${descClass}`}>{card.description}</p>

                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {card.tags.map((tag) => (
                      <span
                        key={tag}
                        className={`rounded-full px-3 py-1 text-[11px] font-semibold ${tagClass}`}
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-6 pt-2">
                  {card.external ? (
                    <a href={card.href} className={ctaClass}>
                      <span>{card.cta}</span>
                      <span className={badgeClass}>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </span>
                    </a>
                  ) : (
                    <Link href={card.href} className={ctaClass}>
                      <span>{card.cta}</span>
                      <span className={badgeClass}>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </span>
                    </Link>
                  )}
                </div>
              </article>
            );
          })}
        </section>

        <SparkleDivider label="Pre-configured Business Presets" className="my-12" />

        {/* Ref 2 White Rounded Tile Cards with Corner Action Circle */}
        <section
          aria-label="Supported business presets"
          className="grid grid-cols-1 gap-4 sm:grid-cols-3"
        >
          {SUPPORTED_PRESETS.map((preset) => {
            const PresetIcon = preset.icon;
            return (
              <TileCard
                key={preset.label}
                tone={preset.tone}
                cornerAction={
                  <Link
                    href="/setup"
                    aria-label={`Set up ${preset.label} workspace`}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--cd-surface-muted)] text-[var(--cd-text)] transition-colors hover:bg-[var(--cd-orange)] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
                  >
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                }
              >
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-[18px] bg-white/80 text-[#06301D] shadow-xs">
                  <PresetIcon className="h-5 w-5" aria-hidden="true" />
                </span>
                <p className="mt-4 font-[family-name:var(--cd-font-display)] text-lg font-extrabold">
                  {preset.label}
                </p>
                <p className="mt-1 text-xs font-medium opacity-80">
                  <span className="font-mono font-bold">{preset.prefix}</span> · {preset.staff}
                </p>
              </TileCard>
            );
          })}
        </section>

        <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--cd-border)] pt-6 text-xs text-[var(--cd-text-muted)]">
          <span>Offline-ready mobile app · Strict RBAC &amp; PostgreSQL RLS · WCAG 2.1 AA</span>
          <span>
            New business?{' '}
            <Link
              href="/setup"
              className="font-bold text-[var(--cd-orange-text)] underline underline-offset-2"
            >
              Create workspace
            </Link>
          </span>
        </footer>
      </main>
    </div>
  );
}

function TenantSignInForm({ accountType }: { accountType: LoginAccountType }) {
  const router = useRouter();
  const { me, logout, setSessionTokens } = useAuth();
  const [mode, setMode] = useState<'otp' | 'password'>('otp');

  // OTP state (phone-first)
  const [channel, setChannel] = useState<'sms' | 'email'>('sms');
  const [countryCode, setCountryCode] = useState('+91');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpDigits, setOtpDigits] = useState<string[]>(Array(OTP_LENGTH).fill(''));
  const [resendSec, setResendSec] = useState(0);
  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);

  // Password state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (resendSec <= 0) {
      return;
    }
    const timer = window.setTimeout(() => setResendSec((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendSec]);

  const destination =
    channel === 'sms'
      ? `${countryCode.startsWith('+') ? countryCode : `+${countryCode}`}${phoneDigits.replace(/\D/g, '')}`
      : emailInput.trim();

  const otpCode = otpDigits.join('');
  const isOwner = accountType === 'owner';

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/v1/auth/otp/request', {
        method: 'POST',
        body: { channel, destination, purpose: 'login' },
      });
      setOtpSent(true);
      setOtpDigits(Array(OTP_LENGTH).fill(''));
      setResendSec(24);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to send OTP');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (otpCode.length !== OTP_LENGTH) {
      setError('Enter the 6-digit verification code.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{
        needs_onboarding: boolean;
        access_token: string | null;
        refresh_token: string | null;
      }>('/api/v1/auth/otp/verify', {
        method: 'POST',
        body: { channel, destination, code: otpCode, purpose: 'login' },
      });

      if (res.needs_onboarding || !res.access_token || !res.refresh_token) {
        router.push('/setup');
        return;
      }
      const profile = await setSessionTokens({
        accessToken: res.access_token,
        refreshToken: res.refresh_token,
      });
      router.replace(profile ? getHomeRouteForRole(profile.role) : '/overview');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid OTP');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{
        access_token: string;
        refresh_token: string;
        memberships: Array<{ tenant_id: string }>;
      }>('/api/v1/auth/login', {
        method: 'POST',
        body: { identifier, password },
      });

      const profile = await setSessionTokens({
        accessToken: res.access_token,
        refreshToken: res.refresh_token,
      });
      if (res.memberships.length > 1) {
        router.replace('/tenants');
      } else {
        router.replace(profile ? getHomeRouteForRole(profile.role) : '/overview');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOtpDigitChange = (index: number, raw: string) => {
    const digitsOnly = raw.replace(/\D/g, '');
    if (digitsOnly.length > 1) {
      const next = [...otpDigits];
      for (let i = 0; i < OTP_LENGTH - index; i += 1) {
        if (digitsOnly[i]) {
          next[index + i] = digitsOnly[i]!;
        }
      }
      setOtpDigits(next);
      const focusIdx = Math.min(OTP_LENGTH - 1, index + digitsOnly.length);
      otpRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...otpDigits];
    next[index] = digitsOnly;
    setOtpDigits(next);
    if (digitsOnly && index < OTP_LENGTH - 1) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, OTP_LENGTH);
    if (!pasted) {
      return;
    }
    e.preventDefault();
    const next = Array(OTP_LENGTH).fill('');
    for (let i = 0; i < pasted.length; i += 1) {
      next[i] = pasted[i]!;
    }
    setOtpDigits(next);
    otpRefs.current[Math.min(OTP_LENGTH - 1, pasted.length - 1)]?.focus();
  };

  return (
    <main className="grid min-h-[100dvh] bg-[var(--cd-bg)] lg:grid-cols-2">
      {/* Left Deep Forest Stage with Overlapping Hero Card + Glass Chips (Ref 1 + Ref 2 + Ref 3) */}
      <section className="hidden flex-col justify-between bg-[#06301D] bg-[radial-gradient(circle_at_top_right,rgba(183,232,192,0.18),transparent_52%)] p-12 text-white lg:flex">
        <div>
          <div className="inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-white/10 px-4 py-2 backdrop-blur-md">
            <span
              aria-hidden="true"
              className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#B7E8C0] font-[family-name:var(--cd-font-display)] text-xs font-extrabold text-[#06301D]"
            >
              CD
            </span>
            <p className="font-[family-name:var(--cd-font-display)] text-sm font-bold text-white">
              Counter Desk
            </p>
          </div>

          <div className="mt-10">
            <TiltedLabelTag tone="mint">
              {isOwner ? 'Shop Owner Portal' : 'Counter & Floor Desk'}
            </TiltedLabelTag>
            <h2 className="mt-4 max-w-md font-[family-name:var(--cd-font-display)] text-5xl font-extrabold leading-[1.02] tracking-tight text-white">
              {isOwner ? (
                <>
                  Run your{' '}
                  <span className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[#B7E8C0]">
                    front desk
                  </span>{' '}
                  effortlessly.
                </>
              ) : (
                <>
                  Stay ahead of{' '}
                  <span className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[#FF9A6B]">
                    every job
                  </span>{' '}
                  today.
                </>
              )}
            </h2>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/75">
              {isOwner
                ? 'Appointments, customers, service cards, and click-to-chat WhatsApp reminders in one calm workspace.'
                : 'Update service card status, check today’s schedule, and coordinate with your shop team.'}
            </p>
          </div>
        </div>

        <div className="my-6">
          <div className="mb-2 flex items-center justify-between px-4">
            <GlassChip leader leaderDirection="down">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#0B4D2E]" aria-hidden="true" />
              15-min rotating auth
            </GlassChip>
            <GlassChip leader leaderDirection="down">
              <MessageCircle className="h-3.5 w-3.5 text-[#D44507]" aria-hidden="true" />
              WhatsApp ready
            </GlassChip>
          </div>
          <OverlapHeroCard
            tone="mint"
            className="mx-auto max-w-md"
            peekContent={<CounterHeroPeekIllustration className="h-36 w-52" />}
          >
            <div className="flex items-center justify-between text-xs font-bold text-[#06301D]">
              <span>Today&apos;s pace</span>
              <span className="rounded-full bg-[#06301D] px-2.5 py-0.5 text-white">Live RLS</span>
            </div>
            <p className="mt-2 font-[family-name:var(--cd-font-display)] text-xl font-extrabold text-[#06301D]">
              Zero missed follow-ups
            </p>
          </OverlapHeroCard>
        </div>

        <p className="text-xs text-white/65">14-day trial, no credit card needed.</p>
      </section>

      {/* Right Warm Cream Glass Form Panel */}
      <section className="flex flex-col items-center justify-center p-5 sm:p-10">
        <div className="cd-animate-in w-full max-w-md">
          {/* Mobile Ref 2 Forest + Mint Header */}
          <div className="mb-5 flex items-center justify-between gap-3 rounded-[28px] bg-[#06301D] p-5 text-white shadow-[var(--cd-shadow-float)] lg:hidden">
            <div>
              <TiltedLabelTag tone="mint">
                {isOwner ? 'Shop Owner' : 'Employee Desk'}
              </TiltedLabelTag>
              <p className="mt-2 font-[family-name:var(--cd-font-display)] text-lg font-extrabold leading-tight">
                {isOwner ? 'Front desk,' : 'Daily jobs,'}{' '}
                <span className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[#B7E8C0]">
                  sorted
                </span>
              </p>
            </div>
            <CounterHeroPeekIllustration className="h-20 w-28 shrink-0" />
          </div>
          <div className="mb-5">
            <Link
              href="/login"
              className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-[var(--cd-border)] bg-[var(--cd-surface)] px-4 text-xs font-semibold text-[var(--cd-text)] shadow-[var(--cd-shadow-card)] transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>All sign-in options</span>
            </Link>
          </div>

          <div className="mb-6">
            <TiltedLabelTag tone={isOwner ? 'mint' : 'orange'}>
              {isOwner ? 'Owner Workspace' : 'Staff & Practitioner'}
            </TiltedLabelTag>
            <h1 className="mt-3 font-[family-name:var(--cd-font-display)] text-3xl font-extrabold tracking-tight text-[var(--cd-text)]">
              {isOwner ? 'Shop Owner sign in' : 'Employee & Technician sign in'}
            </h1>
            <p className="mt-1.5 text-sm text-[var(--cd-text-muted)]">
              {isOwner
                ? '14-day trial, no card needed.'
                : 'Use the mobile number or email invited by your shop owner.'}
            </p>
            {me ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[22px] border border-[var(--cd-border)] bg-[var(--cd-surface)] px-4 py-3 text-xs shadow-[var(--cd-shadow-card)]">
                <span className="text-[var(--cd-text-muted)]">
                  Active session: <strong className="text-[var(--cd-text)]">{me.user.name}</strong>{' '}
                  ({me.role})
                </span>
                <div className="flex items-center gap-2">
                  <Link
                    href={getHomeRouteForRole(me.role)}
                    className="font-bold text-[var(--cd-accent-text)] underline"
                  >
                    Open workspace
                  </Link>
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="font-semibold text-[var(--cd-text)] underline"
                  >
                    Sign out
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          <div className="rounded-[32px] border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)]/92 p-6 shadow-[var(--cd-shadow-float)] backdrop-blur-md sm:p-7">
            {error ? (
              <div className="mb-4">
                <ErrorBanner message={error} />
              </div>
            ) : null}

            {mode === 'otp' ? (
              !otpSent ? (
                <form onSubmit={handleRequestOtp} className="flex flex-col gap-4">
                  {channel === 'sms' ? (
                    <div>
                      <label
                        htmlFor="otp-phone"
                        className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
                      >
                        Mobile number
                      </label>
                      <div className="flex gap-2">
                        <input
                          aria-label="Country code"
                          value={countryCode}
                          onChange={(e) => setCountryCode(e.target.value)}
                          className="min-h-[48px] w-20 rounded-[var(--cd-radius-md)] border border-[var(--cd-border-strong)] bg-[var(--cd-surface)] px-3 text-center font-mono text-sm font-semibold focus:border-[var(--cd-accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
                        />
                        <Input
                          id="otp-phone"
                          type="tel"
                          inputMode="tel"
                          required
                          placeholder="98765 43210"
                          value={phoneDigits}
                          onChange={(e) => setPhoneDigits(e.target.value)}
                        />
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label
                        htmlFor="otp-email"
                        className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
                      >
                        Email address
                      </label>
                      <Input
                        id="otp-email"
                        type="email"
                        required
                        placeholder={isOwner ? 'owner@shop.in' : 'staff@shop.in'}
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                      />
                    </div>
                  )}

                  <PillButton
                    type="submit"
                    variant="orange"
                    withArrow
                    disabled={submitting}
                    className="w-full justify-between"
                  >
                    {submitting ? 'Sending OTP...' : 'Send OTP'}
                  </PillButton>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setChannel((c) => (c === 'sms' ? 'email' : 'sms'));
                        setError(null);
                      }}
                      className="min-h-[44px] font-semibold text-[var(--cd-accent-text)] underline"
                    >
                      {channel === 'sms' ? 'Use email instead' : 'Use mobile number instead'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('password');
                        setError(null);
                      }}
                      className="min-h-[44px] font-semibold text-[var(--cd-text-muted)] underline"
                    >
                      Sign in with password
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="flex flex-col gap-4">
                  <p className="text-xs text-[var(--cd-text-muted)]">
                    Enter the 6-digit code sent to <strong className="font-mono">{destination}</strong>.
                  </p>
                  <div className="flex justify-between gap-2" role="group" aria-label="6-digit OTP">
                    {otpDigits.map((digit, idx) => (
                      <input
                        key={idx}
                        ref={(el) => {
                          otpRefs.current[idx] = el;
                        }}
                        type="text"
                        inputMode="numeric"
                        autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                        maxLength={6}
                        aria-label={`OTP digit ${idx + 1}`}
                        value={digit}
                        onChange={(e) => handleOtpDigitChange(idx, e.target.value)}
                        onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                        onPaste={idx === 0 ? handleOtpPaste : undefined}
                        className="h-13 w-12 min-h-[48px] rounded-[18px] border border-[var(--cd-border-strong)] bg-[var(--cd-surface-warm)] text-center font-mono text-lg font-bold focus:border-[var(--cd-accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)]"
                      />
                    ))}
                  </div>
                  <PillButton
                    type="submit"
                    variant="orange"
                    withArrow
                    disabled={submitting}
                    className="w-full justify-between"
                  >
                    {submitting ? 'Verifying...' : 'Verify & continue'}
                  </PillButton>
                  <div className="flex items-center justify-between text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setOtpSent(false);
                        setOtpDigits(Array(OTP_LENGTH).fill(''));
                      }}
                      className="min-h-[44px] text-[var(--cd-text-muted)] underline"
                    >
                      Change {channel === 'sms' ? 'number' : 'email'}
                    </button>
                    {resendSec > 0 ? (
                      <span className="text-[var(--cd-text-muted)]">Resend in {resendSec}s</span>
                    ) : (
                      <button
                        type="button"
                        onClick={handleRequestOtp}
                        className="min-h-[44px] font-semibold text-[var(--cd-accent-text)] underline"
                      >
                        Resend OTP
                      </button>
                    )}
                  </div>
                </form>
              )
            ) : (
              <form onSubmit={handlePasswordLogin} className="flex flex-col gap-4">
                <div>
                  <label
                    htmlFor="login-identifier"
                    className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
                  >
                    Phone or email
                  </label>
                  <Input
                    id="login-identifier"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                  />
                </div>
                <div>
                  <label
                    htmlFor="login-password"
                    className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
                  >
                    Password
                  </label>
                  <Input
                    id="login-password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
                <PillButton
                  type="submit"
                  variant="orange"
                  withArrow
                  disabled={submitting}
                  className="w-full justify-between"
                >
                  {submitting ? 'Signing in...' : 'Sign in'}
                </PillButton>
                <div className="pt-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('otp');
                      setError(null);
                    }}
                    className="min-h-[44px] font-semibold text-[var(--cd-accent-text)] underline"
                  >
                    Sign in with OTP instead
                  </button>
                </div>
              </form>
            )}
          </div>

          {isOwner ? (
            <p className="mt-5 text-center text-xs text-[var(--cd-text-muted)]">
              New business?{' '}
              <Link href="/setup" className="font-bold text-[var(--cd-orange-text)] underline">
                Create workspace
              </Link>
            </p>
          ) : null}
        </div>
      </section>
    </main>
  );
}

function TenantLoginRouter() {
  const searchParams = useSearchParams();
  const rawType = searchParams.get('type');
  const accountType: LoginAccountType | null =
    rawType === 'owner' ? 'owner' : rawType === 'employee' ? 'employee' : null;

  if (!accountType) {
    return <AccountSelectionWelcome />;
  }

  return <TenantSignInForm accountType={accountType} />;
}

export default function TenantLoginPage() {
  return (
    <Suspense fallback={<AccountSelectionWelcome />}>
      <TenantLoginRouter />
    </Suspense>
  );
}
