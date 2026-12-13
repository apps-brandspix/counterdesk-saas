'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  X,
} from 'lucide-react';
import { Avatar, IconButton } from '@counterdesk/ui';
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
  const [railCollapsed, setRailCollapsed] = useState(false);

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

  const railWidthClass = railCollapsed
    ? 'sm:w-[76px]'
    : 'sm:w-[76px] lg:w-64 min-[1440px]:w-[272px]';
  const labelVisClass = railCollapsed ? 'sr-only' : 'sr-only lg:not-sr-only';

  const renderSidebarBody = (forceExpanded = false) => {
    const labelClass = forceExpanded ? '' : labelVisClass;
    return (
      <div className="flex h-full flex-col justify-between border-r border-[var(--cd-rail-border)] bg-[var(--cd-rail-bg)] bg-[radial-gradient(circle_at_top_left,rgba(14,122,88,0.28),transparent_55%)] p-3 text-[var(--cd-rail-fg)] lg:p-4">
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="mb-4 flex items-center justify-between gap-2 border-b border-[var(--cd-rail-border)] pb-3">
            <div className={`min-w-0 ${forceExpanded ? '' : railCollapsed ? 'mx-auto' : 'mx-auto lg:mx-0'}`}>
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-[var(--cd-accent)] font-[family-name:var(--cd-font-display)] text-sm font-bold text-white"
                >
                  CD
                </span>
                <div className={`min-w-0 ${labelClass}`}>
                  <p className="truncate font-[family-name:var(--cd-font-display)] text-sm font-semibold text-[var(--cd-rail-fg)]">
                    Counter Desk
                  </p>
                  <p className="truncate text-[11px] text-[var(--cd-rail-muted)]">
                    {config.realmLabel} · {roleLabel}
                  </p>
                </div>
              </div>
            </div>
            {!forceExpanded ? (
              <button
                type="button"
                aria-label={railCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                onClick={() => setRailCollapsed((v) => !v)}
                className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--cd-rail-muted)] transition-colors hover:bg-white/10 hover:text-[var(--cd-rail-fg)] lg:inline-flex"
              >
                {railCollapsed ? (
                  <PanelLeftOpen className="h-4 w-4" />
                ) : (
                  <PanelLeftClose className="h-4 w-4" />
                )}
              </button>
            ) : null}
          </div>

          <nav aria-label="Master navigation" className="flex flex-1 flex-col gap-1 overflow-y-auto pr-0.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = item.exact
                ? pathname === item.href
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
              const itemClass = `flex min-h-[48px] items-center ${
                forceExpanded ? 'justify-start px-4' : railCollapsed ? 'justify-center px-3' : 'justify-center px-3 lg:justify-start lg:px-4'
              } gap-3 rounded-full text-sm font-medium transition-all ${
                active
                  ? 'bg-[var(--cd-accent)] text-white shadow-[0_6px_18px_rgba(14,122,88,0.38)]'
                  : 'text-[var(--cd-rail-muted)] hover:bg-white/10 hover:text-[var(--cd-rail-fg)]'
              }`;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={item.label}
                  onClick={() => setDrawerOpen(false)}
                  className={itemClass}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className={`truncate ${labelClass}`}>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col gap-1 border-t border-[var(--cd-rail-border)] pt-3">
          <div className={`mb-1 flex items-center gap-2.5 px-2 py-1 ${labelClass}`}>
            <Avatar name={me.platform_user.name} />
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-[var(--cd-rail-fg)]">
                {me.platform_user.name}
              </p>
              <p className="truncate text-[11px] text-[var(--cd-rail-muted)]">{roleLabel}</p>
            </div>
          </div>
          <button
            type="button"
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            className={`flex min-h-[48px] items-center ${
              forceExpanded ? 'justify-start px-4' : railCollapsed ? 'justify-center px-3' : 'justify-center px-3 lg:justify-start lg:px-4'
            } gap-2 rounded-full text-xs text-[var(--cd-rail-muted)] transition-colors hover:bg-white/10 hover:text-[var(--cd-rail-fg)]`}
          >
            {theme === 'dark' ? <Sun className="h-4 w-4 shrink-0" /> : <Moon className="h-4 w-4 shrink-0" />}
            <span className={labelClass}>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
          </button>
          <button
            type="button"
            title="Sign out"
            onClick={() => void logout().then(() => router.replace('/login'))}
            className={`flex min-h-[48px] items-center ${
              forceExpanded ? 'justify-start px-4' : railCollapsed ? 'justify-center px-3' : 'justify-center px-3 lg:justify-start lg:px-4'
            } gap-2 rounded-full text-xs text-[var(--cd-rail-muted)] transition-colors hover:bg-white/10 hover:text-[var(--cd-rail-fg)]`}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span className={labelClass}>Sign out</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="flex min-h-[100dvh] bg-[var(--cd-bg)] text-[var(--cd-text)]">
      {/* Tablet Slim Rail (640px-1023px) & Laptop/PC Collapsible Sidebar (>= 1024px) */}
      <aside className={`hidden shrink-0 transition-[width] duration-200 sm:sticky sm:top-0 sm:block sm:h-[100dvh] ${railWidthClass}`}>
        {renderSidebarBody(false)}
      </aside>

      {/* Mobile drawer (< 640px) */}
      {drawerOpen ? (
        <div
          id="master-mobile-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Master navigation drawer"
          className="fixed inset-0 z-50 flex sm:hidden"
        >
          <div className="w-72">{renderSidebarBody(true)}</div>
          <button
            type="button"
            aria-label="Close menu"
            className="flex-1 bg-black/50 backdrop-blur-[1px]"
            onClick={() => setDrawerOpen(false)}
          />
        </div>
      ) : null}

      <main className="mx-auto min-w-0 w-full max-w-[1480px] flex-1 px-4 py-5 sm:px-6 min-[1600px]:max-w-[1600px]">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              aria-label="Open menu"
              aria-expanded={drawerOpen}
              aria-controls="master-mobile-drawer"
              onClick={() => setDrawerOpen((v) => !v)}
              className="inline-flex h-12 w-12 min-h-[48px] min-w-[48px] items-center justify-center rounded-full border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] shadow-[var(--cd-shadow-card)] sm:hidden"
            >
              {drawerOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--cd-text-muted)] sm:hidden">
                {config.realmLabel}
              </p>
              <h1 className="truncate font-[family-name:var(--cd-font-display)] text-2xl font-bold tracking-tight text-[var(--cd-text)] sm:text-[30px]">
                {title}
              </h1>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {primaryAction}
            <IconButton
              label="Toggle theme"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="sm:hidden"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </IconButton>
          </div>
        </header>
        {children}
      </main>
    </div>
  );
}
