import type { TemplateKey } from '../components/ui/whatsapp-composer';
import { dayKeyInZone, todayInZone } from './format';

export type AppointmentStatus = 'booked' | 'confirmed' | 'done' | 'cancelled' | 'no_show';

export interface AppointmentWhatsAppAction {
  label: string;
  templateKey: TemplateKey;
}

/**
 * Maps an appointment status to its row WhatsApp action per spec §3.1.
 * Cancelled and no-show rows offer no WhatsApp action.
 */
export function getAppointmentWhatsAppAction(
  status: string,
): AppointmentWhatsAppAction | null {
  switch (status) {
    case 'booked':
      return { label: 'Confirm', templateKey: 'confirm' };
    case 'confirmed':
      // TODO(open-decision): F-07 confirm with Joshua if confirmed rows should use another template
      return { label: 'Message', templateKey: 'confirm' };
    case 'done':
      return { label: 'Say thanks', templateKey: 'thanks' };
    case 'cancelled':
    case 'no_show':
    default:
      return null;
  }
}

/**
 * Done button is only available for booked/confirmed appointments on or before today in the tenant timezone.
 */
export function canMarkAppointmentDone(
  status: string,
  startsAtIso: string,
  timeZone: string,
): boolean {
  if (status !== 'booked' && status !== 'confirmed') {
    return false;
  }
  const apptDay = dayKeyInZone(startsAtIso, timeZone);
  const today = todayInZone(timeZone);
  return Boolean(apptDay) && apptDay <= today;
}
