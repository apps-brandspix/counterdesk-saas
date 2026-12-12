'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Calendar,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Moon,
  Store,
  Sun,
  Users,
} from 'lucide-react';
import { canTenant } from '@counterdesk/contracts/permissions';
import { useAuth } from '../../lib/auth-context';
import { formatCount } from '../../lib/format';
import { Button } from './primitives';

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  visible: boolean;
}

export function AppShell({
  title,
  primaryAction,
  children,
}: {
  title: string;
  primaryAction?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { loading, me, theme, setTheme, logout, switchTenant } = useAuth();
  const [online, setOnline] = useState(true);
  const [impRemaining, setImpRemaining] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !me?.session.is_read_only) {
      setImpRemaining(null);
      return;
    }
    const updateRemaining = () => {
      const expIso = window.sessionStorage.getItem('counterdesk_impersonation_expires');
      if (!expIso) {
        setImpRemaining('30m');
        return;
      }
      const diffMs = Math.max(0, new Date(expIso).getTime() - Date.now());
      const mins = Math.floor(diffMs / 60000);
      const secs = Math.floor((diffMs % 60000) / 1000);
      setImpRemaining(`${mins}m ${String(secs).padStart(2, '0')}s`);
    };
    updateRemaining();
    const timer = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(timer);
  }, [me?.session.is_read_only]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    setOnline(navigator.onLine);
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!loading && !me) {
      router.replace('/signin');
    }
  }, [loading, me, router]);

  if (loading || !me) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[var(--cd-bg)] p-6 text-sm text-[var(--cd-text-muted)]">
        Loading workspace...
      </div>
    );
  }

  const role = me.role;
  const tenant = me.active_tenant;
  const limits = me.plan?.limits;
  const usage = me.usage;

  const limitWarnings: string[] = [];
  if (limits?.max_users && usage.users / limits.max_users >= 0.8) {
    limitWarnings.push(`Team ${usage.users}/${limits.max_users}`);
  }
  if (
    limits?.max_appointments_per_month &&
    usage.appointments_this_month / limits.max_appointments_per_month >= 0.8
  ) {
    limitWarnings.push(
      `Monthly appointments ${usage.appointments_this_month}/${limits.max_appointments_per_month}`,
    );
  }
  if (limits?.max_open_cards && usage.open_cards / limits.max_open_cards >= 0.8) {
    limitWarnings.push(`Open cards ${usage.open_cards}/${limits.max_open_cards}`);
  }

  const navItems: NavItem[] = [
    {
      href: '/today',
      label: 'Today',
      icon: LayoutDashboard,
      visible: canTenant(role, 'today.view'),
    },
    {
      href: '/bookings',
      label: 'Bookings',
      icon: Calendar,
      visible: canTenant(role, 'appointments.view'),
    },
    {
      href: '/customers',
      label: 'Customers',
      icon: Users,
      visible: canTenant(role, 'customers.view'),
    },
    {
      href: '/cards',
      label: 'Cards',
      icon: CreditCard,
      visible: canTenant(role, 'cards.view'),
    },
    {
      href: '/shop',
      label: 'Shop',
      icon: Store,
      visible: true,
    },
  ].filter((item) => item.visible);

  const trialDaysLeft = tenant?.trial_ends_at
    ? Math.max(
        0,
        Math.ceil((new Date(tenant.trial_ends_at).getTime() - Date.now()) / (86400 * 1000)),
      )
    : null;

  return (
    <div className="flex min-h-[100dvh] bg-[var(--cd-bg)] text-[var(--cd-text)]">
      {/* Desktop Left Sidebar (>= 900px) */}
      <aside className="hidden w-60 shrink-0 flex-col justify-between border-r border-[var(--cd-border)] bg-[var(--cd-surface)] p-4 min-[900px]:flex">
        <div>
          <div className="mb-5 border-b border-[var(--cd-border)] pb-3">
            <p className="truncate text-sm font-semibold text-[var(--cd-text)]">
              {tenant?.name ?? 'Counter Desk'}
            </p>
            <p className="text-xs capitalize text-[var(--cd-text-muted)]">
              {me.user.name} · {role}
            </p>
          </div>

          <nav aria-label="Primary navigation" className="flex flex-col gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex min-h-[44px] items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-[var(--cd-accent-subtle)] text-[var(--cd-accent)]'
                      : 'text-[var(--cd-text-muted)] hover:bg-[var(--cd-surface-muted)] hover:text-[var(--cd-text)]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {me.memberships.length > 1 ? (
            <div className="mt-5 border-t border-[var(--cd-border)] pt-4">
              <label
                htmlFor="workspace-switcher"
                className="mb-1 block text-xs text-[var(--cd-text-muted)]"
              >
                Workspace
              </label>
              <select
                id="workspace-switcher"
                value={tenant?.id ?? ''}
                onChange={(e) => void switchTenant(e.target.value)}
                className="w-full rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] px-2.5 py-2 text-xs text-[var(--cd-text)]"
              >
                {me.memberships.map((m) => (
                  <option key={m.tenant_id} value={m.tenant_id}>
                    {m.tenant_name} ({m.role})
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-2 border-t border-[var(--cd-border)] pt-3">
          <button
            type="button"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            className="flex min-h-[40px] items-center gap-2 rounded-md px-3 text-xs text-[var(--cd-text-muted)] hover:bg-[var(--cd-surface-muted)] hover:text-[var(--cd-text)]"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
          </button>
          <button
            type="button"
            onClick={() => void logout().then(() => router.replace('/signin'))}
            className="flex min-h-[40px] items-center gap-2 rounded-md px-3 text-xs text-[var(--cd-text-muted)] hover:bg-[var(--cd-surface-muted)] hover:text-[var(--cd-text)]"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 min-[900px]:pb-0">
        {/* Status Banners */}
        {me.session.is_read_only ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--cd-status-amber-fg)] bg-[var(--cd-status-amber-bg)] px-4 py-2 text-xs font-medium text-[var(--cd-status-amber-fg)]">
            <span>
              Support impersonation session active (read-only{impRemaining ? ` · ${impRemaining} left` : ''}). Writes are disabled.
            </span>
            <button
              type="button"
              onClick={() => {
                window.sessionStorage.removeItem('counterdesk_impersonation_expires');
                void logout().then(() => router.replace('/signin'));
              }}
              className="rounded border border-[var(--cd-status-amber-fg)] px-2.5 py-1 text-xs font-semibold"
            >
              Exit impersonation
            </button>
          </div>
        ) : null}

        {tenant?.status === 'suspended' ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--cd-status-red-fg)] bg-[var(--cd-status-red-bg)] px-4 py-2.5 text-xs font-medium text-[var(--cd-status-red-fg)]">
            <span>
              Workspace suspended — read-only mode. Owner can export data or reactivate billing.
            </span>
            {canTenant(role, 'billing.manage') ? (
              <Link href="/billing" className="underline">
                Go to Billing
              </Link>
            ) : null}
          </div>
        ) : null}

        {tenant?.status === 'past_due' ? (
          <div className="flex items-center justify-between border-b border-[var(--cd-status-amber-fg)] bg-[var(--cd-status-amber-bg)] px-4 py-2 text-xs font-medium text-[var(--cd-status-amber-fg)]">
            <span>Payment failed — retrying. Update payment method to avoid suspension.</span>
            {canTenant(role, 'billing.manage') ? (
              <Link href="/billing" className="underline">
                Billing
              </Link>
            ) : null}
          </div>
        ) : null}

        {tenant?.status === 'trial' && trialDaysLeft !== null ? (
          <div className="flex items-center justify-between border-b border-[var(--cd-border)] bg-[var(--cd-status-blue-bg)] px-4 py-1.5 text-xs text-[var(--cd-status-blue-fg)]">
            <span>
              Growth trial: {formatCount(trialDaysLeft, 'day', 'days')} left
            </span>
            {canTenant(role, 'billing.view') ? (
              <Link href="/billing" className="font-medium underline">
                Choose plan
              </Link>
            ) : null}
          </div>
        ) : null}

        {limitWarnings.length > 0 && canTenant(role, 'reports.view') ? (
          <div className="flex items-center justify-between border-b border-[var(--cd-border)] bg-[var(--cd-status-amber-bg)] px-4 py-1.5 text-xs text-[var(--cd-status-amber-fg)]">
            <span>Approaching plan limits: {limitWarnings.join(', ')}</span>
            {canTenant(role, 'billing.view') ? (
              <Link href="/billing" className="font-medium underline">
                Upgrade
              </Link>
            ) : null}
          </div>
        ) : null}

        {!online ? (
          <div className="border-b border-[var(--cd-border)] bg-[var(--cd-status-grey-bg)] px-4 py-1.5 text-xs text-[var(--cd-status-grey-fg)]">
            Offline — reconnect to load or save workspace records.
          </div>
        ) : null}

        <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-5 sm:px-6">
          <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cd-border)] pb-4">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[var(--cd-text-muted)] min-[900px]:hidden">
                {tenant?.name}
              </p>
              <h1 className="truncate text-xl font-semibold tracking-tight text-[var(--cd-text)]">
                {title}
              </h1>
            </div>
            <div className="flex items-center gap-2">
              {primaryAction}
              <Button
                variant="ghost"
                aria-label="Toggle theme"
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                className="min-[900px]:hidden"
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>
            </div>
          </header>

          {children}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (< 900px) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-[var(--cd-border)] bg-[var(--cd-surface)] pb-[env(safe-area-inset-bottom)] min-[900px]:hidden"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                active ? 'text-[var(--cd-accent)]' : 'text-[var(--cd-text-muted)]'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
