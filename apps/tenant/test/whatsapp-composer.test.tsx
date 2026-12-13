import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WhatsAppComposerModal } from '../src/components/ui/whatsapp-composer';

const mockAuthedFetch = vi.fn();

vi.mock('../src/lib/auth-context', () => ({
  useAuth: () => ({
    authedFetch: mockAuthedFetch,
    me: {
      active_tenant: {
        country_code: '91',
      },
    },
  }),
}));

describe('WhatsAppComposerModal (F-01)', () => {
  beforeEach(() => {
    mockAuthedFetch.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('opens wa.me via anchor click, logs /messages/opened once, and shows no pop-up error', async () => {
    mockAuthedFetch
      .mockResolvedValueOnce({ text: 'Hello Priya', link: 'https://wa.me/919876543210' })
      .mockResolvedValueOnce({ ok: true });

    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const onClose = vi.fn();
    const onLogged = vi.fn();

    render(
      <WhatsAppComposerModal
        open
        onClose={onClose}
        onLogged={onLogged}
        refType="appointment"
        refId="appt-1"
        templateKey="confirm"
        phoneE164="+919876543210"
      />,
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue('Hello Priya')).toBeTruthy();
    });

    const openBtn = screen.getByRole('button', { name: /open in whatsapp/i });
    fireEvent.click(openBtn);

    await waitFor(() => {
      expect(onLogged).toHaveBeenCalledTimes(1);
    });

    expect(clickSpy).toHaveBeenCalledTimes(1);
    const openedCalls = mockAuthedFetch.mock.calls.filter(
      (call) => call[0] === '/api/v1/messages/opened',
    );
    expect(openedCalls).toHaveLength(1);
    expect(screen.queryByText(/pop-up blocked/i)).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('falls back to selecting textarea text when clipboard.writeText rejects', async () => {
    mockAuthedFetch.mockResolvedValueOnce({ text: 'Hello Priya', link: 'https://wa.me/919876543210' });

    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn().mockRejectedValue(new Error('NotAllowedError')),
      },
    });
    const selectSpy = vi.spyOn(HTMLTextAreaElement.prototype, 'select');

    render(
      <WhatsAppComposerModal
        open
        onClose={vi.fn()}
        refType="appointment"
        refId="appt-1"
        templateKey="confirm"
        phoneE164="+919876543210"
      />,
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue('Hello Priya')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /copy text/i }));

    await waitFor(() => {
      expect(screen.getByText(/could not copy automatically/i)).toBeTruthy();
    });
    expect(selectSpy).toHaveBeenCalledTimes(1);
  });
});
