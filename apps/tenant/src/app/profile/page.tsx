'use client';

import React, { useState } from 'react';
import { canTenant } from '@counterdesk/contracts/permissions';
import { AppShell } from '../../components/ui/app-shell';
import {
  Avatar,
  Button,
  ErrorBanner,
  Select,
  StatusPill,
  SurfaceCard,
} from '../../components/ui/primitives';
import { useAuth } from '../../lib/auth-context';

export default function TenantProfilePage() {
  const { me, theme, setTheme, authedFetch } = useAuth();
  const [digestEnabled, setDigestEnabled] = useState(true);
  const [digestHour, setDigestHour] = useState(18);
  const [notifyAssigned, setNotifyAssigned] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!me) {
    return null;
  }

  const role = me.role;
  const roleLabel =
    role === 'owner'
      ? 'Business Owner'
      : role === 'manager'
        ? 'Operations Manager'
        : role === 'practitioner'
          ? (me.preset?.practitioner_label ?? 'Technician')
          : 'Staff';

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      await authedFetch('/api/v1/team/me/notifications', {
        method: 'PATCH',
        body: {
          digest_enabled: digestEnabled,
          digest_hour: digestHour,
          notify_assigned: notifyAssigned,
        },
      });
      setMessage('Notification preferences saved.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save preferences');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell title="Profile & preferences">
      <div className="flex flex-col gap-5">
        {message ? (
          <div
            role="status"
            className="rounded-lg border border-[var(--cd-status-green-fg)] bg-[var(--cd-status-green-bg)] px-4 py-2.5 text-sm text-[var(--cd-status-green-fg)]"
          >
            {message}
          </div>
        ) : null}
        {error ? <ErrorBanner message={error} /> : null}

        <SurfaceCard tone="dark" className="flex flex-col gap-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Avatar name={me.user.name} />
              <div>
                <h2 className="font-[family-name:var(--cd-font-display)] text-lg font-bold text-white">
                  {me.user.name}
                </h2>
                <p className="text-xs text-white/70">
                  {me.user.email ?? me.user.phone_e164 ?? 'Workspace member'}
                </p>
              </div>
            </div>
            <StatusPill tone="green">{roleLabel}</StatusPill>
          </div>
          <dl className="grid gap-3 border-t border-white/10 pt-3 text-xs sm:grid-cols-2">
            <div>
              <dt className="text-white/60">Workspace</dt>
              <dd className="font-medium text-white">{me.active_tenant?.name}</dd>
            </div>
            <div>
              <dt className="text-white/60">Access level</dt>
              <dd className="font-medium text-white">
                {role === 'owner'
                  ? 'Full tenant management & billing'
                  : role === 'manager'
                    ? 'Operations, team & reports (no billing)'
                    : role === 'practitioner'
                      ? 'Assigned appointments & service cards'
                      : 'Front-desk appointments, customers & service cards'}
              </dd>
            </div>
          </dl>
          <div className="flex flex-wrap gap-1.5 border-t border-white/10 pt-3">
            <StatusPill tone="green">Today &amp; bookings</StatusPill>
            <StatusPill tone="green">Service cards</StatusPill>
            <StatusPill tone={canTenant(role, 'customers.view') ? 'green' : 'grey'}>
              {canTenant(role, 'customers.view') ? 'Customers' : 'No customer directory'}
            </StatusPill>
            <StatusPill tone={canTenant(role, 'reports.view') ? 'green' : 'grey'}>
              {canTenant(role, 'reports.view') ? 'Reports' : 'No management reports'}
            </StatusPill>
            <StatusPill tone={canTenant(role, 'billing.view') ? 'green' : 'grey'}>
              {canTenant(role, 'billing.view') ? 'Billing & subscription' : 'No billing access'}
            </StatusPill>
          </div>
        </SurfaceCard>

        <div className="grid gap-4 lg:grid-cols-2">
          <SurfaceCard>
            <h2 className="mb-3 font-[family-name:var(--cd-font-display)] text-base font-semibold text-[var(--cd-text)]">
              Reminder &amp; alert preferences
            </h2>
            <form onSubmit={handleSavePrefs} className="flex flex-col gap-3 text-sm">
              <label className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={digestEnabled}
                  onChange={(e) => setDigestEnabled(e.target.checked)}
                  className="h-4 w-4 accent-[var(--cd-accent)]"
                />
                <span>Daily reminder digest</span>
              </label>
              <label className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={notifyAssigned}
                  onChange={(e) => setNotifyAssigned(e.target.checked)}
                  className="h-4 w-4 accent-[var(--cd-accent)]"
                />
                <span>Notify me when assigned to an appointment or card</span>
              </label>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <label htmlFor="profile-digest-hour" className="text-xs text-[var(--cd-text-muted)]">
                  Digest time
                </label>
                <Select
                  id="profile-digest-hour"
                  value={digestHour}
                  onChange={(e) => setDigestHour(Number(e.target.value))}
                  className="w-28"
                >
                  {[8, 9, 10, 17, 18, 19, 20].map((hr) => (
                    <option key={hr} value={hr}>
                      {String(hr).padStart(2, '0')}:00
                    </option>
                  ))}
                </Select>
                <Button type="submit" variant="primary" withArrow disabled={saving}>
                  {saving ? 'Saving...' : 'Save preferences'}
                </Button>
              </div>
            </form>
          </SurfaceCard>

          <SurfaceCard tone="warm" className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-[family-name:var(--cd-font-display)] text-base font-semibold text-[var(--cd-text)]">
                Appearance
              </h2>
              <p className="text-xs text-[var(--cd-text-muted)]">
                Current theme: <span className="capitalize">{theme}</span>
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            >
              Switch to {theme === 'dark' ? 'light' : 'dark'} mode
            </Button>
          </SurfaceCard>
        </div>
      </div>
    </AppShell>
  );
}
