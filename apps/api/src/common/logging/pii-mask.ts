/**
 * Masks phone numbers and emails before writing diagnostic logs.
 * Never log raw PII or WhatsApp message bodies.
 */
export function maskPhone(phone: string): string {
  const cleaned = phone.trim();
  if (cleaned.length <= 4) {
    return '****';
  }
  return `${cleaned.slice(0, 4)}xxxxxx${cleaned.slice(-2)}`;
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) {
    return '***';
  }
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}
