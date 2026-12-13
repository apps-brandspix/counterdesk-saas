import { describe, expect, it, vi } from 'vitest';
import {
  canMarkAppointmentDone,
  getAppointmentWhatsAppAction,
} from '../src/lib/appointment-actions';

describe('appointment row actions (F-07)', () => {
  it('maps appointment statuses to the spec §3.1 WhatsApp action', () => {
    expect(getAppointmentWhatsAppAction('booked')).toEqual({
      label: 'Confirm',
      templateKey: 'confirm',
    });
    expect(getAppointmentWhatsAppAction('confirmed')).toEqual({
      label: 'Message',
      templateKey: 'confirm',
    });
    expect(getAppointmentWhatsAppAction('done')).toEqual({
      label: 'Say thanks',
      templateKey: 'thanks',
    });
    expect(getAppointmentWhatsAppAction('cancelled')).toBeNull();
    expect(getAppointmentWhatsAppAction('no_show')).toBeNull();
  });

  it('allows Done only for booked/confirmed appointments on or before today in tenant zone', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-13T10:00:00.000Z')); // 15:30 IST on 2026-12-13
    try {
      expect(canMarkAppointmentDone('booked', '2026-12-13T04:30:00.000Z', 'Asia/Kolkata')).toBe(
        true,
      );
      expect(canMarkAppointmentDone('confirmed', '2026-12-12T04:30:00.000Z', 'Asia/Kolkata')).toBe(
        true,
      );
      expect(canMarkAppointmentDone('booked', '2026-12-14T04:30:00.000Z', 'Asia/Kolkata')).toBe(
        false,
      );
      expect(canMarkAppointmentDone('done', '2026-12-13T04:30:00.000Z', 'Asia/Kolkata')).toBe(
        false,
      );
      expect(
        canMarkAppointmentDone('cancelled', '2026-12-13T04:30:00.000Z', 'Asia/Kolkata'),
      ).toBe(false);
      expect(canMarkAppointmentDone('no_show', '2026-12-13T04:30:00.000Z', 'Asia/Kolkata')).toBe(
        false,
      );
    } finally {
      vi.useRealTimers();
    }
  });
});
