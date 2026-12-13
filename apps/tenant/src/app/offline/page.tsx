export default function OfflineFallbackPage() {
  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-[var(--cd-bg)] p-6 text-center">
      <div className="max-w-sm rounded-[var(--cd-radius-lg)] border border-[var(--cd-border)] bg-[var(--cd-surface)] p-6 shadow-[var(--cd-shadow-card)]">
        <h1 className="font-[family-name:var(--cd-font-display)] text-xl font-bold text-[var(--cd-text)]">
          You are offline
        </h1>
        <p className="mt-2 text-sm text-[var(--cd-text-muted)]">
          Reconnect to load new bookings or save changes.
        </p>
      </div>
    </main>
  );
}
