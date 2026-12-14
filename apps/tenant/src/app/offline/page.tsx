import { EmptyDeskIllustration, TiltedLabelTag } from '@counterdesk/ui';

export default function OfflineFallbackPage() {
  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-[#06301D] p-6 text-center">
      <div className="max-w-md rounded-[36px] bg-[var(--cd-cream)] p-8 text-[var(--cd-charcoal)] shadow-[0_28px_60px_rgba(0,0,0,0.45)]">
        <TiltedLabelTag tone="orange">Connection paused</TiltedLabelTag>
        <div className="my-5 flex justify-center">
          <EmptyDeskIllustration className="h-28 w-40" />
        </div>
        <h1 className="font-[family-name:var(--cd-font-display)] text-3xl font-extrabold text-[var(--cd-charcoal)]">
          You are{' '}
          <span className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[#0B4D2E]">
            offline
          </span>
        </h1>
        <p className="mt-2 text-sm text-[#5C5A55]">
          Reconnect to load new bookings or save changes to your desk.
        </p>
      </div>
    </main>
  );
}
