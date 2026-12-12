'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  Building2,
  CreditCard,
  Layers,
  LogOut,
  Menu,
  Moon,
  ScrollText,
  Settings,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import { canPlatform } from '@counterdesk/contracts/permissions';
import { useMasterAuth } from '../lib/master-auth-context';

export function MasterShell({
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
  const { loading, me, theme, setTheme, logout } = useMasterAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (!loading && !me) {
      router.replace('/login');
    }
  }, [loading, me, router]);

  if (loading || !me) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[var(--cd-bg)] p-6 text-sm text-[var(--cd-text-muted)]">
        Loading Master Console...
      </div>
    );
  }

  const role = me.platform_user.role;
  const navItems = [
    { href: '/', label: 'Overview', icon: Activity, visible: canPlatform(role, 'overview.view') },
    {
      href: '/tenants',
      label: 'Tenants',
      icon: Building2,
      visible: canPlatform(role, 'tenants.view'),
    },
    {
      href: '/plans',
      label: 'Plans & pricing',
      icon: Layers,
      visible: canPlatform(role, 'plans.view'),
    },
    {
      href: '/billing',
      label: 'Billing',
      icon: CreditCard,
      visible: canPlatform(role, 'billing.view'),
    },
    {
      href: '/audit-log',
      label: 'Audit log',
      icon: ScrollText,
      visible: canPlatform(role, 'audit_log.view'),
    },
    {
      href: '/platform-users',
      label: 'Platform users',
      icon: ShieldCheck,
      visible: canPlatform(role, 'platform_users.view'),
    },
    {
      href: '/settings',
      label: 'Settings',
      icon: Settings,
      visible: canPlatform(role, 'presets.view'),
    },
  ].filter((item) => item.visible);

  const sidebarBody = (
    <div className="flex h-full flex-col justify-between bg-[var(--cd-sidebar-bg)] p-4 text-[var(--cd-sidebar-fg)]">
      <div>
        <div className="mb-6 border-b border-white/10 pb-3">
          <p className="text-sm font-semibold">Counter Desk</p>
          <p className="text-xs text-[var(--cd-sidebar-muted)]">Master dashboard</p>
        </div>

        <nav aria-label="Master navigation" className="flex flex-col gap-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === '/'
                ? pathname === '/'
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setDrawerOpen(false)}
                className={`flex min-h-[40px] items-center gap-2.5 rounded-md px-3 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[var(--cd-accent)] text-white'
                    : 'text-[var(--cd-sidebar-muted)] hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="flex flex-col gap-2 border-t border-white/10 pt-3">
        <div className="px-2 text-xs">
          <p className="truncate font-medium">{me.platform_user.name}</p>
          <p className="truncate text-[var(--cd-sidebar-muted)]">{role}</p>
        </div>
        <button
          type="button"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          className="flex min-h-[38px] items-center gap-2 rounded-md px-2 text-xs text-[var(--cd-sidebar-muted)] hover:bg-white/5 hover:text-white"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
        </button>
        <button
          type="button"
          onClick={() => void logout().then(() => router.replace('/login'))}
          className="flex min-h-[38px] items-center gap-2 rounded-md px-2 text-xs text-[var(--cd-sidebar-muted)] hover:bg-white/5 hover:text-white"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-[100dvh] bg-[var(--cd-bg)] text-[var(--cd-text)]">
      {/* Desktop sidebar >= 1024px */}
      <aside className="hidden w-60 shrink-0 lg:block">{sidebarBody}</aside>

      {/* Mobile/tablet drawer < 1024px */}
      {drawerOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64">{sidebarBody}</div>
          <button
            type="button"
            aria-label="Close menu"
            className="flex-1 bg-black/50"
            onClick={() => setDrawerOpen(false)}
          />
        </div>
      ) : null}

      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cd-border)] pb-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setDrawerOpen((v) => !v)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-[var(--cd-border)] bg-[var(--cd-surface)] lg:hidden"
            >
              {drawerOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <h1 className="text-xl font-semibold text-[var(--cd-text)]">{title}</h1>
          </div>
          {primaryAction}
        </header>
        {children}
      </main>
    </div>
  );
}
