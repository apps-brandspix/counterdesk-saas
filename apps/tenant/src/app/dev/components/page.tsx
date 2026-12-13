'use client';

import React, { useState } from 'react';
import {
  Avatar,
  Banner,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  FilterChipRail,
  ForbiddenState,
  IconButton,
  Input,
  LoadingRows,
  ModalDialog,
  PillSearchBar,
  QuickActionBar,
  RadialSegmentedGauge,
  SegmentedProgress,
  Select,
  SplitSpecPanel,
  StatTile,
  StatusPill,
  SurfaceCard,
  SyncStatusLine,
  UsageBar,
} from '@counterdesk/ui';
import { Bell, CheckCircle2, Layers, Search, Wrench } from 'lucide-react';

export default function DevComponentsPage() {
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [chip, setChip] = useState<'all' | 'ready' | 'working'>('all');

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-[family-name:var(--cd-font-display)] text-2xl font-bold text-[var(--cd-text)]">
            Counter Desk UI Gallery
          </h1>
          <p className="text-sm text-[var(--cd-text-muted)]">
            Shared primitives from @counterdesk/ui (light &amp; dark via system/data-theme).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <IconButton label="Search">
            <Search className="h-5 w-5" />
          </IconButton>
          <IconButton label="Notifications">
            <Bell className="h-5 w-5" />
          </IconButton>
        </div>
      </header>

      <SurfaceCard className="flex flex-wrap items-center gap-3">
        <Button variant="primary" withArrow>
          Primary CTA
        </Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="danger">Danger</Button>
        <Button variant="secondary" onClick={() => setModalOpen(true)}>
          Open Dialog
        </Button>
        <Button variant="danger" onClick={() => setConfirmOpen(true)}>
          Open Confirm
        </Button>
      </SurfaceCard>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Bookings" value={14} sublabel="6 done" />
        <StatTile label="Reminders" value={5} sublabel="for tomorrow" />
        <StatTile label="Open cards" value={9} sublabel="3 ready" />
        <StatTile label="Balance due" value="₹12,450" sublabel="on open cards" />
      </div>

      <SurfaceCard className="flex flex-wrap items-center gap-2">
        <Avatar name="Priya Nair" />
        <StatusPill tone="green">Confirmed</StatusPill>
        <StatusPill tone="amber">Awaiting parts</StatusPill>
        <StatusPill tone="red">Overdue</StatusPill>
        <StatusPill tone="blue">Booked</StatusPill>
        <StatusPill tone="grey">Closed</StatusPill>
        <SyncStatusLine status="synced" />
        <SyncStatusLine status="syncing" />
        <SyncStatusLine status="offline" pendingCount={3} />
      </SurfaceCard>

      <SurfaceCard className="flex flex-col gap-4">
        <SegmentedProgress currentStep={3} totalSteps={5} />
        <UsageBar label="Monthly appointments" used={1250} limit={1500} />
        <UsageBar label="Open cards" used={200} limit={200} />
        <PillSearchBar
          value={search}
          onChange={setSearch}
          placeholder="Search cards, customers, or bookings..."
          ariaLabel="Gallery search"
        />
        <FilterChipRail
          value={chip}
          onChange={setChip}
          options={[
            { key: 'all', label: 'All', icon: <Layers className="h-5 w-5" />, count: 14 },
            { key: 'working', label: 'Working', icon: <Wrench className="h-5 w-5" />, count: 6 },
            { key: 'ready', label: 'Ready', icon: <CheckCircle2 className="h-5 w-5" />, count: 3 },
          ]}
        />
        <QuickActionBar label="Quick add record" onClick={() => setModalOpen(true)} />
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="dev-input" className="mb-1 block text-xs text-[var(--cd-text-muted)]">
              Text input
            </label>
            <Input id="dev-input" placeholder="Type here..." />
          </div>
          <div>
            <label htmlFor="dev-select" className="mb-1 block text-xs text-[var(--cd-text-muted)]">
              Select
            </label>
            <Select id="dev-select">
              <option value="a">Option A</option>
              <option value="b">Option B</option>
            </Select>
          </div>
        </div>
      </SurfaceCard>

      <SplitSpecPanel
        spec={
          <SurfaceCard tone="dark" className="flex flex-col items-center gap-4">
            <RadialSegmentedGauge
              value={9}
              max={14}
              displayValue="9/14"
              eyebrow="Today"
              label="Appointments completed"
              sublabel="64% complete"
              onDark
            />
          </SurfaceCard>
        }
      >
        <div className="flex flex-col gap-3">
          <Banner tone="info">Trial ends in 10 days.</Banner>
          <Banner tone="warning">You are at 85% of your monthly appointment limit.</Banner>
          <ErrorBanner message="Could not reach server." onRetry={() => undefined} />
          <EmptyState title="No items yet" description="Create your first record to get started." />
          <ForbiddenState />
          <LoadingRows count={2} />
        </div>
      </SplitSpecPanel>

      <ModalDialog open={modalOpen} title="Sample Dialog" onClose={() => setModalOpen(false)}>
        <p className="text-sm text-[var(--cd-text-muted)]">
          Radix-backed accessible dialog with focus trap and scroll lock.
        </p>
      </ModalDialog>

      <ConfirmDialog
        open={confirmOpen}
        title="Confirm action?"
        description="This states the consequence clearly."
        confirmLabel="Confirm"
        onConfirm={() => setConfirmOpen(false)}
        onClose={() => setConfirmOpen(false)}
      />
    </main>
  );
}
