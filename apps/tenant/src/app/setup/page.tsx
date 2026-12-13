'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { Button, ErrorBanner, Input, SurfaceCard } from '../../components/ui/primitives';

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
    <main className="grid min-h-[100dvh] grid-cols-1 bg-[var(--cd-canvas-warm)] lg:grid-cols-[0.85fr_1.15fr]">
      <section className="hidden flex-col justify-between bg-[var(--cd-brand-deep)] bg-[radial-gradient(circle_at_top_left,rgba(14,122,88,0.45),transparent_55%)] p-12 text-white lg:flex">
        <div>
          <div className="inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--cd-accent)] font-[family-name:var(--cd-font-display)] text-xs font-bold text-white">
              CD
            </span>
            <span className="font-[family-name:var(--cd-font-display)] text-sm font-bold text-white">
              Counter Desk
            </span>
          </div>
          <h2 className="mt-10 max-w-md font-[family-name:var(--cd-font-display)] text-4xl font-bold leading-tight text-white">
            Tailored for your counter from day one.
          </h2>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/75">
            Pick your business preset to pre-load service card labels, status workflows, and WhatsApp templates.
          </p>
        </div>
        <p className="text-xs text-white/60">14-day Growth trial · No credit card required.</p>
      </section>

      <section className="flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-xl">
          <div className="mb-5">
            <span className="inline-block -rotate-1 rounded-[10px] bg-[var(--cd-brand-deep)] px-3.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-white">
              14-day Growth trial
            </span>
            <h1 className="mt-3 font-[family-name:var(--cd-font-display)] text-2xl font-bold text-[var(--cd-text)] sm:text-3xl">
              Set up your workspace
            </h1>
            <p className="mt-1 text-sm text-[var(--cd-text-muted)]">
              Starts a 14-day Growth trial. You can change labels later in Shop settings.
            </p>
          </div>

          <SurfaceCard className="p-6 sm:p-7">
            {error ? (
              <div className="mb-4">
                <ErrorBanner message={error} />
              </div>
            ) : null}

            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <div>
                <label
                  htmlFor="setup-biz-name"
                  className="mb-1.5 block text-xs font-medium text-[var(--cd-text-muted)]"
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
                <span className="mb-2 block text-xs font-medium text-[var(--cd-text-muted)]">
                  Business type
                </span>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {PRESET_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setBusinessTypeKey(opt.key)}
                      className={`rounded-[18px] border p-3.5 text-left transition-all ${
                        businessTypeKey === opt.key
                          ? 'border-[var(--cd-accent)] bg-[var(--cd-surface-tinted)] shadow-sm'
                          : 'border-[var(--cd-border)] bg-[var(--cd-surface-muted)] hover:border-[var(--cd-border-strong)]'
                      }`}
                    >
                      <p className="text-sm font-semibold text-[var(--cd-text)]">{opt.label}</p>
                      <p className="mt-0.5 text-xs text-[var(--cd-text-muted)]">{opt.sub}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="setup-owner-name"
                    className="mb-1.5 block text-xs font-medium text-[var(--cd-text-muted)]"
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
                    className="mb-1.5 block text-xs font-medium text-[var(--cd-text-muted)]"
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
                    className="mb-1.5 block text-xs font-medium text-[var(--cd-text-muted)]"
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
                    className="mb-1.5 block text-xs font-medium text-[var(--cd-text-muted)]"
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
                  className="mb-1.5 block text-xs font-medium text-[var(--cd-text-muted)]"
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

              <Button type="submit" variant="primary" withArrow disabled={submitting} className="w-full justify-between">
                {submitting ? 'Creating workspace...' : 'Create workspace'}
              </Button>
            </form>

            <div className="mt-5 border-t border-[var(--cd-border)] pt-3 text-xs text-[var(--cd-text-muted)]">
              Already have a workspace?{' '}
              <Link href="/login" className="font-semibold text-[var(--cd-accent-text)] underline">
                Sign in
              </Link>
            </div>
          </SurfaceCard>
        </div>
      </section>
    </main>
  );
}
