'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LogOut,
  Menu,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import { useMasterAuth } from '../lib/master-auth-context';
import { getMasterWorkspaceConfig } from './workspaces/master-nav';

interface MasterShellMeta {
  active: boolean;
  title: string;
  primaryAction?: React.ReactNode;
}

const MasterShellContext = createContext<React.Dispatch<
  React.SetStateAction<MasterShellMeta>
> | null>(null);

export function MasterShellProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [meta, setMeta] = useState<MasterShellMeta>({ active: false, title: 'Master Console' });
  if (pathname === '/login' || !meta.active) {
    return <MasterShellContext.Provider value={setMeta}>{children}</MasterShellContext.Provider>;
  }
  return (
    <MasterShellContext.Provider value={setMeta}>
      <MasterShellFrame title={meta.title} primaryAction={meta.primaryAction}>
        {children}
      </MasterShellFrame>
    </MasterShellContext.Provider>
  );
}

export function MasterShell({
  title,
  primaryAction,
  children,
}: {
  title: string;
  primaryAction?: React.ReactNode;
  children: React.ReactNode;
}) {
  const setMeta = useContext(MasterShellContext);
  useEffect(() => {
    if (!setMeta) {
      return;
    }
    setMeta({ active: true, title, primaryAction });
  }, [setMeta, title, primaryAction]);

  if (setMeta) {
    return <>{children}</>;
  }

  return (
    <MasterShellFrame title={title} primaryAction={primaryAction}>
      {children}
    </MasterShellFrame>
  );
}

function MasterShellFrame({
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
    if (!drawerOpen) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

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
  const config = getMasterWorkspaceConfig(role);
  const roleLabel = config.roleLabel;
  const navItems = config.nav;

  const isLightRail = role === 'support' || role === 'finance';
  const railSurfaceClass =
    role === 'super_admin'
      ? 'bg-[var(--cd-sidebar-bg)] text-[var(--cd-sidebar-fg)]'
      : role === 'support'
        ? 'border-r border-[var(--cd-border)] bg-[var(--cd-surface)] text-[var(--cd-text)]'
        : 'border-r border-[var(--cd-border)] bg-[var(--cd-surface-muted)] text-[var(--cd-text)]';
  const railDividerClass = isLightRail ? 'border-[var(--cd-border)]' : 'border-white/10';
  const railMutedClass = isLightRail
    ? 'text-[var(--cd-text-muted)]'
    : 'text-[var(--cd-sidebar-muted)]';

  const sidebarBody = (
    <div className={`flex h-full flex-col justify-between p-4 ${railSurfaceClass}`}>
      <div>
        <div className={`mb-6 border-b pb-3 ${railDividerClass}`}>
          <p className={`text-[11px] font-semibold uppercase tracking-wider ${railMutedClass}`}>
            {config.realmLabel}
          </p>
          <p className="mt-0.5 text-sm font-semibold">Counter Desk</p>
          <p className={`mt-0.5 text-xs ${railMutedClass}`}>{roleLabel}</p>
        </div>

        <nav aria-label="Master navigation" className="flex flex-col gap-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = item.exact
              ? pathname === item.href
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
            const itemClass =
              role === 'super_admin'
                ? `flex min-h-[48px] items-center gap-2.5 rounded-full px-4 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-[var(--cd-accent)] text-white'
                      : 'text-[var(--cd-sidebar-muted)] hover:bg-white/5 hover:text-white'
                  }`
                : `flex min-h-[46px] items-center gap-2.5 rounded-[8px] px-3.5 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-[var(--cd-accent-subtle)] font-semibold text-[var(--cd-accent-text)]'
                      : 'text-[var(--cd-text-muted)] hover:bg-[var(--cd-bg)] hover:text-[var(--cd-text)]'
                  }`;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setDrawerOpen(false)}
                className={itemClass}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className={`flex flex-col gap-2 border-t pt-3 ${railDividerClass}`}>
        <div className="px-2 text-xs">
          <p className="truncate font-medium">{me.platform_user.name}</p>
          <p className={`truncate ${railMutedClass}`}>{roleLabel}</p>
        </div>
        <button
          type="button"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          className={`flex min-h-[48px] items-center gap-2 rounded-[8px] px-3 text-xs ${
            isLightRail
              ? 'text-[var(--cd-text-muted)] hover:bg-[var(--cd-bg)] hover:text-[var(--cd-text)]'
              : 'text-[var(--cd-sidebar-muted)] hover:bg-white/5 hover:text-white'
          }`}
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
        </button>
        <button
          type="button"
          onClick={() => void logout().then(() => router.replace('/login'))}
          className={`flex min-h-[48px] items-center gap-2 rounded-[8px] px-3 text-xs ${
            isLightRail
              ? 'text-[var(--cd-text-muted)] hover:bg-[var(--cd-bg)] hover:text-[var(--cd-text)]'
              : 'text-[var(--cd-sidebar-muted)] hover:bg-white/5 hover:text-white'
          }`}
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
        <div
          id="master-mobile-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Master navigation drawer"
          className="fixed inset-0 z-50 flex lg:hidden"
        >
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
              aria-expanded={drawerOpen}
              aria-controls="master-mobile-drawer"
              onClick={() => setDrawerOpen((v) => !v)}
              className="inline-flex h-12 w-12 min-h-[48px] min-w-[48px] items-center justify-center rounded-full border border-[var(--cd-border)] bg-[var(--cd-surface)] lg:hidden"
            >
              {drawerOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <h1 className="font-[family-name:var(--cd-font-display)] text-2xl font-bold text-[var(--cd-text)]">
              {title}
            </h1>
          </div>
          {primaryAction}
        </header>
        {children}
      </main>
    </div>
  );
}
