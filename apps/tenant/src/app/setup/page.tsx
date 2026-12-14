'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, Plus } from 'lucide-react';
import {
  AvatarStack,
  CounterHeroPeekIllustration,
  OverlapHeroCard,
  PillButton,
  RatingBadge,
  TiltedLabelTag,
} from '@counterdesk/ui';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { ErrorBanner, Input } from '../../components/ui/primitives';

const PRESET_OPTIONS = [
  { key: 'mobile_repair', label: 'Mobile repair', sub: 'Repair cards, technician, warranty' },
  { key: 'clinic', label: 'Clinic / hospital', sub: 'Patient cards, doctor, visits' },
  { key: 'parlour', label: 'Beauty parlour', sub: 'Service cards, stylist, visits' },
  { key: 'other', label: 'Other service business', sub: 'Service cards, staff, warranty' },
];

export default function SetupWorkspacePage() {
  const router = useRouter();
  const { setSessionTokens } = useAuth();
  const [businessName, setBusinessName] = useState('');
  const [businessTypeKey, setBusinessTypeKey] = useState('mobile_repair');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [address, setAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{ access_token: string; refresh_token: string }>(
        '/api/v1/tenants',
        {
          method: 'POST',
          body: {
            business_name: businessName,
            business_type_key: businessTypeKey,
            owner_name: ownerName,
            phone: phone || undefined,
            email: email || undefined,
            password: password || undefined,
            country_code: '91',
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
            currency: 'INR',
            address: address || undefined,
          },
        },
      );
      await setSessionTokens({
        accessToken: res.access_token,
        refreshToken: res.refresh_token,
      });
      router.replace('/owner');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create workspace');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="grid min-h-[100dvh] grid-cols-1 bg-[var(--cd-bg)] lg:grid-cols-[0.88fr_1.12fr]">
      <section className="hidden flex-col justify-between bg-[#06301D] bg-[radial-gradient(circle_at_top_left,rgba(183,232,192,0.22),transparent_55%)] p-12 text-white lg:flex">
        <div>
          <div className="inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-white/10 px-4 py-2 backdrop-blur-md">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#B7E8C0] font-[family-name:var(--cd-font-display)] text-xs font-extrabold text-[#06301D]">
              CD
            </span>
            <span className="font-[family-name:var(--cd-font-display)] text-sm font-bold text-white">
              Counter Desk
            </span>
          </div>
          <div className="mt-10">
            <TiltedLabelTag tone="mint">14-day Growth trial</TiltedLabelTag>
            <h2 className="mt-4 max-w-md font-[family-name:var(--cd-font-display)] text-5xl font-extrabold leading-[1.02] text-white">
              Tailored for your{' '}
              <span className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[#B7E8C0]">
                counter
              </span>{' '}
              from day one.
            </h2>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/75">
              Pick your business preset to pre-load service card labels, status workflows, and
              WhatsApp templates.
            </p>
          </div>
        </div>

        <OverlapHeroCard
          tone="mint"
          className="mx-auto w-full max-w-md"
          peekContent={<CounterHeroPeekIllustration className="h-36 w-52" />}
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <AvatarStack
              headline="3 min"
              names={['Mobile Fix', 'City Clinic', 'Aura']}
              caption="average setup time"
            />
            <RatingBadge score="4.9" />
          </div>
        </OverlapHeroCard>

        <p className="text-xs text-white/65">No credit card required during trial.</p>
      </section>

      <section className="flex items-center justify-center p-5 sm:p-10">
        <div className="cd-animate-in w-full max-w-xl">
          <div className="mb-5">
            <TiltedLabelTag tone="orange">New Business Onboarding</TiltedLabelTag>
            <h1 className="mt-3 font-[family-name:var(--cd-font-display)] text-3xl font-extrabold text-[var(--cd-text)] sm:text-4xl">
              Set up your{' '}
              <span className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[var(--cd-accent-text)]">
                workspace
              </span>
            </h1>
            <p className="mt-1.5 text-sm text-[var(--cd-text-muted)]">
              Starts a 14-day Growth trial. You can change labels later in Shop settings.
            </p>
          </div>

          <div className="rounded-[32px] border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] p-6 shadow-[var(--cd-shadow-float)] sm:p-7">
            {error ? (
              <div className="mb-4">
                <ErrorBanner message={error} />
              </div>
            ) : null}

            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <div>
                <label
                  htmlFor="setup-biz-name"
                  className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
                >
                  Business name
                </label>
                <Input
                  id="setup-biz-name"
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="Sri Mobile Care"
                />
              </div>

              <div>
                <span className="mb-2 block text-xs font-semibold text-[var(--cd-text-muted)]">
                  Business type
                </span>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {PRESET_OPTIONS.map((opt) => {
                    const active = businessTypeKey === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setBusinessTypeKey(opt.key)}
                        className={`relative rounded-[24px] border p-4 pr-12 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cd-focus-ring)] ${
                          active
                            ? 'border-[var(--cd-forest)] bg-[var(--cd-surface-sage)] text-[#06301D] shadow-sm dark:text-white'
                            : 'border-[var(--cd-border)] bg-[var(--cd-surface-warm)] hover:border-[var(--cd-border-strong)]'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`absolute right-3.5 top-3.5 inline-flex h-7 w-7 items-center justify-center rounded-full ${
                            active
                              ? 'bg-[#06301D] text-white'
                              : 'bg-[var(--cd-surface)] text-[var(--cd-text-muted)]'
                          }`}
                        >
                          {active ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                        </span>
                        <p className="font-[family-name:var(--cd-font-display)] text-sm font-bold">
                          {opt.label}
                        </p>
                        <p className="mt-0.5 text-xs opacity-80">{opt.sub}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="setup-owner-name"
                    className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
                  >
                    Your name
                  </label>
                  <Input
                    id="setup-owner-name"
                    required
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="Rajesh S"
                  />
                </div>
                <div>
                  <label
                    htmlFor="setup-phone"
                    className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
                  >
                    WhatsApp number
                  </label>
                  <Input
                    id="setup-phone"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="setup-email"
                    className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
                  >
                    Email (optional)
                  </label>
                  <Input
                    id="setup-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@shop.in"
                  />
                </div>
                <div>
                  <label
                    htmlFor="setup-password"
                    className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
                  >
                    Password (optional, min 8)
                  </label>
                  <Input
                    id="setup-password"
                    type="password"
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="setup-address"
                  className="mb-1.5 block text-xs font-semibold text-[var(--cd-text-muted)]"
                >
                  Shop address (shown in messages)
                </label>
                <Input
                  id="setup-address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Gandhipuram, Coimbatore"
                />
              </div>

              <PillButton
                type="submit"
                variant="orange"
                withArrow
                disabled={submitting}
                className="w-full justify-between"
              >
                {submitting ? 'Creating workspace...' : 'Create workspace'}
              </PillButton>
            </form>

            <div className="mt-5 border-t border-[var(--cd-border)] pt-3.5 text-xs text-[var(--cd-text-muted)]">
              Already have a workspace?{' '}
              <Link href="/login" className="font-bold text-[var(--cd-accent-text)] underline">
                Sign in
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
