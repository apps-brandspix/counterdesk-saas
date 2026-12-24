'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { EmptyDeskIllustration, PillButton, TiltedLabelTag } from '@counterdesk/ui';
import { AppShell } from '../../components/ui/app-shell';
import { Avatar, ErrorBanner, ListCard, StatusPill } from '../../components/ui/primitives';
import { useAuth } from '../../lib/auth-context';
import { buildLoginRedirectUrl, getHomeRouteForRole } from '../../lib/role-routing';

export default function TenantsPickerPage() {
  const router = useRouter();
  const { loading, me, switchTenant } = useAuth();
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && !me) {
      const search = typeof window !== 'undefined' ? window.location.search : '';
      router.replace(buildLoginRedirectUrl(`/tenants${search}`));
    }
  }, [loading, me, router]);

  const handleSelect = async (tenantId: string) => {
    setSwitchingId(tenantId);
    setError(null);
    try {
      const profile = await switchTenant(tenantId);
      router.push(getHomeRouteForRole(profile.role));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to switch workspace');
    } finally {
      setSwitchingId(null);
    }
  };

  return (
    <AppShell title="Your workspaces">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-[32px] bg-[image:var(--cd-brand-gradient)] p-6 text-white shadow-[var(--cd-shadow-float)]">
        <div>
          <TiltedLabelTag tone="mint">Multi-shop switcher</TiltedLabelTag>
          <h2 className="mt-3 font-[family-name:var(--cd-font-display)] text-2xl font-extrabold">
            Choose a{' '}
            <span className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[var(--cd-accent-soft)]">
              counter
            </span>{' '}
            to open
          </h2>
        </div>
        <EmptyDeskIllustration className="h-20 w-28" />
      </div>

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} />
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        {me?.memberships.map((m) => (
          <ListCard
            key={m.tenant_id}
            leading={<Avatar name={m.tenant_name} tone="mint" />}
            title={m.tenant_name}
            subtitle={
              <span className="mt-1 inline-flex items-center gap-2">
                <StatusPill tone="grey">{m.role}</StatusPill>
                <StatusPill tone={m.tenant_status === 'active' ? 'green' : 'blue'}>
                  {m.tenant_status}
                </StatusPill>
              </span>
            }
            action={
              <PillButton
                variant={m.tenant_id === me.active_tenant?.id ? 'secondary' : 'orange'}
                withArrow={m.tenant_id !== me.active_tenant?.id}
                disabled={switchingId === m.tenant_id}
                onClick={() => void handleSelect(m.tenant_id)}
              >
                {m.tenant_id === me.active_tenant?.id ? 'Active' : 'Open'}
              </PillButton>
            }
          />
        ))}
      </div>
    </AppShell>
  );
}
