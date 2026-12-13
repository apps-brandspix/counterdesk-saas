'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Button } from '@counterdesk/ui';
import { X } from 'lucide-react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface InstallContextValue {
  canInstall: boolean;
  isIosSafari: boolean;
  isStandalone: boolean;
  promptInstall: () => Promise<void>;
  markBookingSaved: () => void;
}

const NOOP_INSTALL: InstallContextValue = {
  canInstall: false,
  isIosSafari: false,
  isStandalone: false,
  promptInstall: async () => undefined,
  markBookingSaved: () => undefined,
};

const InstallContext = createContext<InstallContextValue>(NOOP_INSTALL);

const BOOKING_SAVED_KEY = 'counterdesk_first_booking_saved';
const INSTALL_DISMISSED_KEY = 'counterdesk_install_banner_dismissed';

export function detectIosOrIpadOs(ua: string, maxTouchPoints: number, platform: string): boolean {
  if (/iPhone|iPad|iPod/i.test(ua)) {
    return true;
  }
  return (/Macintosh|MacIntel/i.test(ua) || platform === 'MacIntel') && maxTouchPoints > 1;
}

export function InstallProvider({ children }: { children: React.ReactNode }) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIosSafari, setIsIosSafari] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [bookingSaved, setBookingSaved] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const standalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsStandalone(Boolean(standalone));

    const ios = detectIosOrIpadOs(
      navigator.userAgent,
      navigator.maxTouchPoints ?? 0,
      navigator.platform ?? '',
    );
    setIsIosSafari(ios && !standalone);

    setBookingSaved(window.localStorage.getItem(BOOKING_SAVED_KEY) === '1');
    setDismissed(window.localStorage.getItem(INSTALL_DISMISSED_KEY) === '1');

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  const promptInstall = useCallback(async () => {
    if (!deferredPrompt) {
      return;
    }
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setDeferredPrompt(null);
    }
  }, [deferredPrompt]);

  const markBookingSaved = useCallback(() => {
    setBookingSaved(true);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(BOOKING_SAVED_KEY, '1');
    }
  }, []);

  const dismissBanner = () => {
    setDismissed(true);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(INSTALL_DISMISSED_KEY, '1');
    }
  };

  const showBanner = bookingSaved && !dismissed && !isStandalone && (Boolean(deferredPrompt) || isIosSafari);

  return (
    <InstallContext.Provider
      value={{
        canInstall: Boolean(deferredPrompt),
        isIosSafari,
        isStandalone,
        promptInstall,
        markBookingSaved,
      }}
    >
      {children}
      {showBanner ? (
        <aside
          aria-label="Install app"
          className="fixed bottom-20 left-4 right-4 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-[var(--cd-radius-md)] border border-[var(--cd-border)] bg-[var(--cd-surface)] p-3.5 text-xs shadow-lg min-[900px]:bottom-4 min-[900px]:left-auto min-[900px]:right-4"
        >
          <div>
            <p className="font-semibold text-[var(--cd-text)]">Install Counter Desk</p>
            <p className="text-[var(--cd-text-muted)]">
              {isIosSafari
                ? 'Tap Share, then Add to Home Screen, then Add.'
                : 'Add to your home screen for quick front-desk access.'}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {deferredPrompt ? (
              <Button variant="primary" onClick={() => void promptInstall()}>
                Install
              </Button>
            ) : null}
            <button
              type="button"
              aria-label="Dismiss install banner"
              onClick={dismissBanner}
              className="inline-flex h-12 w-12 min-h-[48px] min-w-[48px] items-center justify-center rounded-full text-[var(--cd-text-muted)] hover:bg-[var(--cd-surface-muted)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </aside>
      ) : null}
    </InstallContext.Provider>
  );
}

export function useInstall(): InstallContextValue {
  return useContext(InstallContext);
}
