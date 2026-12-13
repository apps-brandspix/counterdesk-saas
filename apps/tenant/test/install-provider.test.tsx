import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { detectIosOrIpadOs, InstallProvider, useInstall } from '../src/components/install-provider';

function InstallConsumer() {
  const { canInstall, markBookingSaved, promptInstall } = useInstall();
  return (
    <div>
      <span data-testid="can-install">{String(canInstall)}</span>
      <button type="button" onClick={markBookingSaved}>
        Save booking
      </button>
      <button type="button" onClick={() => void promptInstall()}>
        Trigger install
      </button>
    </div>
  );
}

describe('InstallProvider (F-33)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn().mockReturnValue({ matches: false }),
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('captures early beforeinstallprompt and shows banner only after first booking is saved', () => {
    render(
      <InstallProvider>
        <InstallConsumer />
      </InstallProvider>,
    );

    const promptMock = vi.fn().mockResolvedValue(undefined);
    const ev = new Event('beforeinstallprompt') as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
    };
    ev.prompt = promptMock;
    ev.userChoice = Promise.resolve({ outcome: 'accepted' });

    act(() => {
      window.dispatchEvent(ev);
    });

    expect(screen.getByTestId('can-install').textContent).toBe('true');
    // Not shown on first load before booking
    expect(screen.queryByRole('complementary', { name: /install app/i })).toBeNull();

    // Shown after first booking saved
    fireEvent.click(screen.getByRole('button', { name: 'Save booking' }));
    expect(screen.getByRole('complementary', { name: /install app/i })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Trigger install' }));
    expect(promptMock).toHaveBeenCalledTimes(1);
  });

  it('detects iPadOS Safari via MacIntel + maxTouchPoints > 1', () => {
    expect(detectIosOrIpadOs('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5, 'MacIntel')).toBe(
      true,
    );
    expect(detectIosOrIpadOs('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0, 'MacIntel')).toBe(
      false,
    );
  });
});
