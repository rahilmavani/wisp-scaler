import "server-only";
import QRCode from "qrcode";

/** Email through Resend when RESEND_API_KEY is set. Without a verified domain Resend only delivers to
 * the account's own inbox, so DEMO_CUSTOMER_EMAIL (if set) receives every customer email, with the
 * intended address in the subject. */

export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

/** Where a customer's email goes: their own address, or the demo inbox when one is set. */
export function emailFor(customerEmail: string | null | undefined): string | null {
  return customerEmail || process.env.DEMO_CUSTOMER_EMAIL || null;
}

export interface Attachment { filename: string; content: string; content_id?: string }

/** A UPI QR as an inline email image: put <img src="cid:pay-qr"> in the HTML. */
export async function qrAttachment(upi: string): Promise<Attachment> {
  const png = await QRCode.toBuffer(upi, { width: 300, margin: 1 });
  return { filename: "pay-qr.png", content: png.toString("base64"), content_id: "pay-qr" };
}

export async function sendEmail(to: string, subject: string, html: string, attachments: Attachment[] = []): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("RESEND_API_KEY is not set");
  const redirect = process.env.DEMO_CUSTOMER_EMAIL;
  const from = process.env.RESEND_FROM || "onboarding@resend.dev";
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: from.includes("<") ? from : `Hisaab Bolo <${from}>`,
      to: [redirect || to],
      subject: redirect && redirect !== to ? `${subject} (for ${to})` : subject,
      html,
      ...(attachments.length ? { attachments } : {}),
    }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** The payment email: heading, line, pay button
 * with the inline UPI QR beside it, the items and total, and a footer. Email-safe: tables + inline styles. */
export function paymentEmailHtml(o: {
  to: string; heading: string; lead: string; payUrl: string; amount: string; upiId: string;
  rows: { name: string; amount: string }[]; footer: string;
}): string {
  const rows = o.rows.map((r) =>
    `<tr><td style="padding:6px 0;color:#0f1a33">${esc(r.name)}</td><td style="padding:6px 0;text-align:right;color:#0f1a33">${esc(r.amount)}</td></tr>`).join("");
  return `<!doctype html><html><body style="margin:0;background:#eef2fa;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2fa;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#f4f7fd;border-radius:20px;padding:28px">
<tr><td>
<p style="margin:0 0 14px;color:#55617d;font-size:13px">To: ${esc(o.to)}</p>
<h1 style="margin:0 0 10px;color:#0f1a33;font-size:22px;line-height:1.3">${esc(o.heading)}</h1>
<p style="margin:0 0 18px;color:#33405e;font-size:15px;line-height:1.5">${o.lead}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td valign="middle">
<a href="${esc(o.payUrl)}" style="display:inline-block;background:#2f6fed;color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;padding:12px 20px;border-radius:999px">Pay ${esc(o.amount)} with any UPI app</a>
<p style="margin:10px 0 0;color:#55617d;font-size:13px">or scan with any UPI app · pays ${esc(o.upiId)}</p>
</td>
<td width="140" align="right" valign="middle"><img src="cid:pay-qr" width="132" height="132" alt="UPI QR code" style="display:block;border:0"></td>
</tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:22px;border-top:1px solid #d9e0ee;font-size:14px">
${rows}
<tr><td style="padding:10px 0 0;font-weight:bold;color:#0f1a33">Total</td><td style="padding:10px 0 0;text-align:right;font-weight:bold;color:#0f1a33">${esc(o.amount)}</td></tr>
</table>
<p style="margin:18px 0 0;color:#8a94ab;font-size:12px">${esc(o.footer)}</p>
</td></tr></table>
</td></tr></table></body></html>`;
}
