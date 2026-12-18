'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import {
  AvatarStack,
  CounterHeroPeekIllustration,
  OverlapHeroCard,
  RatingBadge,
  TiltedLabelTag,
} from '@counterdesk/ui';
import { CreateWorkspaceForm } from '../../components/auth/owner-auth-portal';

export default function SetupWorkspacePage() {
  return (
    <main className="grid min-h-[100dvh] grid-cols-1 bg-[var(--cd-bg)] lg:grid-cols-[0.88fr_1.12fr]">
      <section className="hidden flex-col justify-between bg-[#06301D] bg-[radial-gradient(circle_at_top_left,rgba(183,232,192,0.22),transparent_55%)] p-12 text-white lg:flex">
        <div>
          <div className="inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-white/10 px-4 py-2 backdrop-blur-md">
            <span
              aria-hidden="true"
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#f7f7f7] p-1 shadow-xs"
            >
              <Image
                src="/counterdesk-mark.png"
                alt=""
                width={28}
                height={28}
                unoptimized
                className="h-full w-full object-contain"
              />
            </span>
            <span className="font-[family-name:var(--cd-font-display)] text-sm font-bold text-white">
              Counter Desk
            </span>
          </div>
          <div className="mt-10">
            <TiltedLabelTag tone="mint">14-day Growth trial</TiltedLabelTag>
            <h2 className="mt-4 max-w-md font-[family-name:var(--cd-font-display)] text-5xl font-extrabold leading-[1.02] text-white">
              Tailored for your{' '}
              <span className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[#B7E8C0]">
                counter
              </span>{' '}
              from day one.
            </h2>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/75">
              Pick your business preset to pre-load service card labels, status workflows, and
              WhatsApp templates.
            </p>
          </div>
        </div>

        <OverlapHeroCard
          tone="mint"
          className="mx-auto w-full max-w-md"
          peekContent={<CounterHeroPeekIllustration className="h-36 w-52" />}
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <AvatarStack
              headline="3 min"
              names={['Mobile Fix', 'City Clinic', 'Aura']}
              caption="average setup time"
            />
            <RatingBadge score="4.9" />
          </div>
        </OverlapHeroCard>

        <p className="text-xs text-white/65">No credit card required during trial.</p>
      </section>

      <section className="flex items-center justify-center p-5 sm:p-10">
        <div className="cd-animate-in w-full max-w-xl">
          <div className="mb-4">
            <Link
              href="/login?type=owner"
              className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-[var(--cd-border)] bg-[var(--cd-surface)] px-4 text-xs font-semibold text-[var(--cd-text)] shadow-[var(--cd-shadow-card)] transition-transform hover:-translate-y-0.5"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Shop Owner sign in</span>
            </Link>
          </div>

          <div className="mb-5">
            <TiltedLabelTag tone="orange">New Business Onboarding</TiltedLabelTag>
            <h1 className="mt-3 font-[family-name:var(--cd-font-display)] text-3xl font-extrabold text-[var(--cd-text)] sm:text-4xl">
              Set up your{' '}
              <span className="font-[family-name:var(--cd-font-serif)] font-normal italic text-[var(--cd-accent-text)]">
                workspace
              </span>
            </h1>
            <p className="mt-1.5 text-sm text-[var(--cd-text-muted)]">
              Starts a 14-day Growth trial. You can change labels later in Shop settings.
            </p>
          </div>

          <div className="rounded-[32px] border border-[var(--cd-card-border,var(--cd-border))] bg-[var(--cd-surface)] p-6 shadow-[var(--cd-shadow-float)] sm:p-7">
            <CreateWorkspaceForm />

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--cd-border)] pt-3.5 text-xs text-[var(--cd-text-muted)]">
              <span>
                Already have a workspace?{' '}
                <Link
                  href="/login?type=owner"
                  className="font-bold text-[var(--cd-accent-text)] underline"
                >
                  Shop Owner sign in
                </Link>
              </span>
              <span>
                Invited as an employee?{' '}
                <Link
                  href="/login?type=employee&mode=register"
                  className="font-bold text-[var(--cd-orange-text)] underline"
                >
                  Join with invite code
                </Link>
              </span>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
