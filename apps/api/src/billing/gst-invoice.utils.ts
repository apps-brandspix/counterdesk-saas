import type { PoolClient } from 'pg';
import { uuidv7 } from '../common/utils/uuid-v7.js';

export function getIndianFinancialYear(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1; // 1-12
  const startYear = month >= 4 ? year : year - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, '0');
  return `FY${String(startYear).slice(-2)}-${endShort}`;
}

/**
 * Generates a valid single-page PDF 1.4 buffer containing GST invoice details
 * without requiring external binary Chromium/PDF dependencies.
 */
export function buildGstInvoicePdfBuffer(invoice: {
  number: string;
  financial_year: string;
  tenant_name: string;
  billing_legal_name?: string;
  billing_gstin?: string;
  billing_address?: string;
  plan_name: string;
  subtotal_minor: number;
  discount_minor: number;
  tax_rate_bps: number;
  tax_minor: number;
  total_minor: number;
  currency: string;
  issued_at: string;
  status: string;
}): Buffer {
  const fmt = (minor: number) => `${invoice.currency} ${(minor / 100).toFixed(2)}`;
  const lines = [
    `COUNTER DESK SAAS - TAX INVOICE (${invoice.status.toUpperCase()})`,
    `Invoice No: ${invoice.number}   FY: ${invoice.financial_year}`,
    `Issued At: ${invoice.issued_at.slice(0, 10)}`,
    `Customer: ${invoice.billing_legal_name || invoice.tenant_name}`,
    invoice.billing_gstin ? `GSTIN: ${invoice.billing_gstin}` : 'GSTIN: Unregistered',
    invoice.billing_address ? `Address: ${invoice.billing_address}` : '',
    `--------------------------------------------------`,
    `Plan: ${invoice.plan_name}`,
    `Subtotal: ${fmt(invoice.subtotal_minor)}`,
    `Discount: -${fmt(invoice.discount_minor)}`,
    `GST (${(invoice.tax_rate_bps / 100).toFixed(2)}%): ${fmt(invoice.tax_minor)}`,
    `Total Paid: ${fmt(invoice.total_minor)}`,
  ].filter(Boolean);

  const escapePdf = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const textOps = lines
    .map((line, idx) => `BT /F1 11 Tf 48 ${760 - idx * 18} Td (${escapePdf(line)}) Tj ET`)
    .join('\n');

  const objects: string[] = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj',
    `4 0 obj << /Length ${Buffer.byteLength(textOps, 'utf8')} >> stream\n${textOps}\nendstream endobj`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
  ];

  let body = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, 'utf8'));
    body += `${obj}\n`;
  }
  const xrefPos = Buffer.byteLength(body, 'utf8');
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    body += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  body += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(body, 'utf8');
}

export async function issueSequentialGstInvoice(
  client: PoolClient,
  params: {
    tenantId: string;
    subscriptionId: string;
    subtotalMinor: number;
    discountMinor: number;
    taxRateBps: number;
    currency: string;
    gateway: 'razorpay' | 'stripe' | 'offline';
    gatewayInvoiceId?: string | null;
    planName: string;
    paidAt?: Date;
  },
) {
  const fy = getIndianFinancialYear(params.paidAt);

  // Serialize invoice sequence per financial year using an advisory lock
  await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`inv:${fy}`]);
  const seqRes = await client.query<{ cnt: string }>(
    'SELECT count(*)::text AS cnt FROM invoices WHERE financial_year = $1',
    [fy],
  );
  const nextSeq = Number(seqRes.rows[0]?.cnt ?? 0) + 1;
  const invoiceNumber = `CD-${fy}-${String(nextSeq).padStart(4, '0')}`;

  const tenantRes = await client.query<{
    name: string;
    settings: { billing_profile?: { legal_name?: string; address?: string; gstin?: string } };
  }>('SELECT name, settings FROM tenants WHERE id = $1', [params.tenantId]);
  const tenant = tenantRes.rows[0];
  const billingProfile = tenant?.settings?.billing_profile ?? {};

  const taxableMinor = Math.max(0, params.subtotalMinor - params.discountMinor);
  const taxMinor = Math.round((taxableMinor * params.taxRateBps) / 10000);
  const totalMinor = taxableMinor + taxMinor;

  const invoiceId = uuidv7();
  const { rows } = await client.query(
    `INSERT INTO invoices (
      id, tenant_id, subscription_id, financial_year, number,
      subtotal_minor, discount_minor, tax_rate_bps, tax_minor, total_minor,
      currency, status, billing_snapshot, line_items, gateway, gateway_invoice_id,
      issued_at, paid_at, pdf_url
    ) VALUES (
      $1, $2, $3, $4, $5,
      $6, $7, $8, $9, $10,
      $11, 'paid', $12::jsonb, $13::jsonb, $14, $15,
      now(), $16, $17
    )
    RETURNING *`,
    [
      invoiceId,
      params.tenantId,
      params.subscriptionId,
      fy,
      invoiceNumber,
      params.subtotalMinor,
      params.discountMinor,
      params.taxRateBps,
      taxMinor,
      totalMinor,
      params.currency,
      JSON.stringify({
        tenant_name: tenant?.name ?? '',
        legal_name: billingProfile.legal_name ?? tenant?.name ?? '',
        address: billingProfile.address ?? '',
        gstin: billingProfile.gstin ?? '',
      }),
      JSON.stringify([
        {
          description: `Counter Desk ${params.planName} subscription`,
          amount_minor: params.subtotalMinor,
        },
      ]),
      params.gateway,
      params.gatewayInvoiceId ?? null,
      (params.paidAt ?? new Date()).toISOString(),
      `/api/v1/billing/invoices/${invoiceId}/pdf`,
    ],
  );

  return rows[0]!;
}
