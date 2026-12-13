'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Activity, Calendar, CreditCard } from 'lucide-react';
import { AppShell } from '../../components/ui/app-shell';
import {
  EmptyState,
  ErrorBanner,
  ForbiddenState,
  LoadingRows,
  StatusPill,
  SurfaceCard,
  type PillTone,
} from '../../components/ui/primitives';
import { useAuth } from '../../lib/auth-context';
import { formatDateInZone, formatTimeInZone } from '../../lib/format';
import { getWorkspaceLinks, isEmployeeRole } from '../../lib/role-routing';

interface ActivityEntry {
  id: string;
  kind: 'card' | 'appointment';
  title: string;
  subtitle: string;
  status: string;
  tone: PillTone;
  timestamp: string;
  href: string;
}

export default function EmployeeActivityPage() {
  const { me, authedFetch } = useAuth();
  const [entries, setEntries] = useState<ActivityEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadActivity = useCallback(async () => {
    if (!me || !isEmployeeRole(me.role)) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const tz = me.active_tenant?.timezone ?? 'UTC';
    const links = getWorkspaceLinks(me.role);
    const statusLabels = new Map((me.preset?.card_statuses ?? []).map((s) => [s.key, s.label]));
    try {
      const [cardsRes, apptsRes] = await Promise.all([
        authedFetch<{
          items: Array<{
            id: string;
            number: string;
            item: string;
            customer_name: string;
            status: string;
            updated_at: string;
          }>;
        }>('/api/v1/cards?limit=25'),
        authedFetch<{
          items: Array<{
            id: string;
            service: string;
            customer_name: string;
            status: string;
            starts_at: string;
          }>;
        }>('/api/v1/appointments?limit=25'),
      ]);

      const combined: ActivityEntry[] = [
        ...cardsRes.items.map((c) => ({
          id: `card-${c.id}`,
          kind: 'card' as const,
          title: `${c.number} · ${c.item}`,
          subtitle: c.customer_name,
          status: statusLabels.get(c.status as never) ?? c.status,
          tone: (c.status === 'ready'
            ? 'green'
            : c.status === 'waiting'
              ? 'red'
              : c.status === 'closed'
                ? 'grey'
                : 'blue') as PillTone,
          timestamp: c.updated_at,
          href: `${links.cards}/${c.id}`,
        })),
        ...apptsRes.items.map((a) => ({
          id: `appt-${a.id}`,
          kind: 'appointment' as const,
          title: a.service,
          subtitle: `${a.customer_name} · ${formatTimeInZone(a.starts_at, tz)}`,
          status: a.status,
          tone: (a.status === 'confirmed'
            ? 'green'
            : a.status === 'done'
              ? 'grey'
              : a.status === 'cancelled'
                ? 'red'
                : 'blue') as PillTone,
          timestamp: a.starts_at,
          href: links.appointments,
        })),
      ].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

      setEntries(combined);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load activity');
    } finally {
      setLoading(false);
    }
  }, [me, authedFetch]);

  useEffect(() => {
    void loadActivity();
  }, [loadActivity]);

  if (!me) {
    return null;
  }

  if (!isEmployeeRole(me.role)) {
    return (
      <AppShell title="My activity">
        <ForbiddenState message="This activity feed is for Staff and Practitioners." />
      </AppShell>
    );
  }

  const tz = me.active_tenant?.timezone ?? 'UTC';

  return (
    <AppShell title="My activity">
      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={() => void loadActivity()} />
        </div>
      ) : null}

      {loading ? (
        <LoadingRows count={4} />
      ) : entries.length === 0 ? (
        <EmptyState
          title="No activity yet"
          description="Updates to your assigned appointments and service cards will appear here."
        />
      ) : (
        <SurfaceCard className="p-0">
          <ul className="divide-y divide-[var(--cd-border)]">
            {entries.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[var(--cd-surface-muted)] text-[var(--cd-accent-text)]">
                    {entry.kind === 'card' ? (
                      <CreditCard className="h-4 w-4" />
                    ) : entry.kind === 'appointment' ? (
                      <Calendar className="h-4 w-4" />
                    ) : (
                      <Activity className="h-4 w-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <Link
                      href={entry.href}
                      className="block truncate text-sm font-medium text-[var(--cd-text)] hover:underline"
                    >
                      {entry.title}
                    </Link>
                    <p className="truncate text-xs text-[var(--cd-text-muted)]">
                      {entry.subtitle} · {formatDateInZone(entry.timestamp, tz)}
                    </p>
                  </div>
                </div>
                <StatusPill tone={entry.tone}>{entry.status}</StatusPill>
              </li>
            ))}
          </ul>
        </SurfaceCard>
      )}
    </AppShell>
  );
}
