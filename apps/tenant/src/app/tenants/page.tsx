'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '../../components/ui/app-shell';
import { Button, ErrorBanner, StatusPill, SurfaceCard } from '../../components/ui/primitives';
import { useAuth } from '../../lib/auth-context';
import { getHomeRouteForRole } from '../../lib/role-routing';

export default function TenantsPickerPage() {
  const router = useRouter();
  const { me, switchTenant } = useAuth();
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSelect = async (tenantId: string) => {
    setSwitchingId(tenantId);
    setError(null);
    try {
      await switchTenant(tenantId);
      const nextRole = me?.memberships.find((m) => m.tenant_id === tenantId)?.role ?? me?.role;
      router.push(nextRole ? getHomeRouteForRole(nextRole) : '/overview');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to switch workspace');
    } finally {
      setSwitchingId(null);
    }
  };

  return (
    <AppShell title="Your workspaces">
      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} />
        </div>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        {me?.memberships.map((m) => (
          <SurfaceCard key={m.tenant_id} className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[var(--cd-text)]">
                {m.tenant_name}
              </p>
              <div className="mt-1 flex items-center gap-2">
                <StatusPill tone="grey">{m.role}</StatusPill>
                <StatusPill tone={m.tenant_status === 'active' ? 'green' : 'blue'}>
                  {m.tenant_status}
                </StatusPill>
              </div>
            </div>
            <Button
              variant={m.tenant_id === me.active_tenant?.id ? 'secondary' : 'primary'}
              withArrow={m.tenant_id !== me.active_tenant?.id}
              disabled={switchingId === m.tenant_id}
              onClick={() => void handleSelect(m.tenant_id)}
            >
              {m.tenant_id === me.active_tenant?.id ? 'Active' : 'Open'}
            </Button>
          </SurfaceCard>
        ))}
      </div>
    </AppShell>
  );
}
