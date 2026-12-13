'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { Button, ErrorBanner, SurfaceCard } from '../../components/ui/primitives';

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
    <main className="flex min-h-[100dvh] items-center justify-center bg-[var(--cd-bg)] p-4 sm:p-8">
      <div className="w-full max-w-lg">
        <div className="mb-5">
          <h1 className="text-xl font-semibold text-[var(--cd-text)]">Set up your workspace</h1>
          <p className="mt-1 text-sm text-[var(--cd-text-muted)]">
            Starts a 14-day Growth trial. You can change labels later in Shop settings.
          </p>
        </div>

        <SurfaceCard>
          {error ? (
            <div className="mb-4">
              <ErrorBanner message={error} />
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div>
              <label
                htmlFor="setup-biz-name"
                className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
              >
                Business name
              </label>
              <input
                id="setup-biz-name"
                required
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="Sri Mobile Care"
                className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
              />
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-medium text-[var(--cd-text-muted)]">
                Business type
              </span>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {PRESET_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setBusinessTypeKey(opt.key)}
                    className={`rounded-md border p-3 text-left transition-colors ${
                      businessTypeKey === opt.key
                        ? 'border-[var(--cd-accent)] bg-[var(--cd-accent-subtle)]'
                        : 'border-[var(--cd-border)] bg-[var(--cd-surface)]'
                    }`}
                  >
                    <p className="text-sm font-medium text-[var(--cd-text)]">{opt.label}</p>
                    <p className="text-xs text-[var(--cd-text-muted)]">{opt.sub}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="setup-owner-name"
                  className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
                >
                  Your name
                </label>
                <input
                  id="setup-owner-name"
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="Rajesh S"
                  className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="setup-phone"
                  className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
                >
                  WhatsApp number
                </label>
                <input
                  id="setup-phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="setup-email"
                  className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
                >
                  Email (optional)
                </label>
                <input
                  id="setup-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@shop.in"
                  className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="setup-password"
                  className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
                >
                  Password (optional, min 8)
                </label>
                <input
                  id="setup-password"
                  type="password"
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="setup-address"
                className="mb-1 block text-xs font-medium text-[var(--cd-text-muted)]"
              >
                Shop address (shown in messages)
              </label>
              <input
                id="setup-address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Gandhipuram, Coimbatore"
                className="min-h-[44px] w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-3 text-sm"
              />
            </div>

            <Button type="submit" variant="primary" disabled={submitting} className="w-full">
              {submitting ? 'Creating workspace...' : 'Create workspace'}
            </Button>
          </form>

          <div className="mt-4 border-t border-[var(--cd-border)] pt-3 text-xs text-[var(--cd-text-muted)]">
            Already have a workspace?{' '}
            <Link href="/login" className="font-medium text-[var(--cd-accent-text)] underline">
              Sign in
            </Link>
          </div>
        </SurfaceCard>
      </div>
    </main>
  );
}
