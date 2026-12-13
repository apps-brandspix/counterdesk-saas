export default function OfflineFallbackPage() {
  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-[var(--cd-canvas-warm)] p-6 text-center">
      <div className="max-w-sm rounded-[24px] border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] p-7 shadow-[var(--cd-shadow-float)]">
        <span className="inline-block rounded-full bg-[var(--cd-highlight-subtle)] px-3 py-1 text-xs font-semibold text-[var(--cd-highlight-text)]">
          Connection paused
        </span>
        <h1 className="mt-3 font-[family-name:var(--cd-font-display)] text-2xl font-bold text-[var(--cd-text)]">
          You are offline
        </h1>
        <p className="mt-2 text-sm text-[var(--cd-text-muted)]">
          Reconnect to load new bookings or save changes.
        </p>
      </div>
    </main>
  );
}
