import "server-only";
import crypto from "node:crypto";
import { all, getSetting, one, run, tx } from "./db";
import { now, today } from "./clock";
import { emit } from "./events";
import { getCustomer, customerDue } from "./customers";
import { inr } from "./money";
import { DAY, istDayStart, fmtDate } from "./time";
import { sendEmail, emailConfigured, emailFor, qrAttachment, paymentEmailHtml } from "./email";

export interface BillItem { name: string; qty: number; unit: string; price_paise: number; total_paise: number }
export interface Bill {
  id: number; number: string; customer_id: number | null; items: BillItem[]; subtotal_paise: number; gst_paise: number;
  total_paise: number; gst_number: string | null; due_date: number | null; status: "pending" | "paid" | "overdue" | "cancelled";
  pay_token: string; created_by: number | null; created_at: number; paid_at: number | null; sent_via: string | null;
  recurring_id: number | null; reminded_at: number | null;
}
export interface BillView extends Bill {
  customer_name: string | null; customer_phone: string | null; customer_email: string | null; created_by_name: string | null;
  events: { at: number; kind: string; text: string }[];
  calls: { id: number; status: string; outcome: string | null; promised_date: number | null; summary: string | null; transcript: { role: string; text: string }[]; link_sent: number; created_at: number; mode: string }[];
  pay_url: string; upi_uri: string;
}

type Row = Omit<Bill, "items"> & { items: string };

function parse(r: Row): Bill {
  return { ...r, items: JSON.parse(r.items) as BillItem[] };
}

export function baseUrl(): string {
  return (process.env.PUBLIC_BASE_URL || "http://localhost:3000").replace(/\/$/, "");
}

/** MERCHANT_UPI_ID wins over the shop setting, so every QR pays the real UPI ID. */
export function merchantUpi(): string {
  return process.env.MERCHANT_UPI_ID || getSetting("merchant_upi", "kushbang123@oksbi");
}

export function upiUri(amountPaise: number, note: string): string {
  const pa = merchantUpi();
  const pn = getSetting("shop_name", "Hisaab Bolo Shop");
  const params = new URLSearchParams({ pa, pn, am: (amountPaise / 100).toFixed(2), cu: "INR", tn: note });
  return `upi://pay?${params.toString()}`;
}

function nextNumber(): string {
  const r = one<{ n: number | null }>("select max(cast(substr(number, 4) as integer)) as n from bills")!;
  return `HB-${(r.n ?? 100) + 1}`;
}

function event(billId: number, kind: string, text: string, at = now()): void {
  run("insert into bill_events (bill_id, at, kind, text) values (?, ?, ?, ?)", billId, at, kind, text);
}

export function getBill(id: number): Bill | undefined {
  const r = one<Row>("select * from bills where id = ? and undone = 0", id);
  return r ? parse(r) : undefined;
}

export function billByToken(token: string): Bill | undefined {
  const r = one<Row>("select * from bills where pay_token = ? and undone = 0", token);
  return r ? parse(r) : undefined;
}

export function billView(id: number): BillView | null {
  const b = getBill(id);
  if (!b) return null;
  const c = b.customer_id ? getCustomer(b.customer_id) : undefined;
  const by = b.created_by ? one<{ name: string }>("select name from users where id = ?", b.created_by)?.name ?? null : null;
  return {
    ...b,
    customer_name: c?.name ?? null, customer_phone: c?.phone ?? null, customer_email: c?.email ?? null, created_by_name: by,
    events: all("select at, kind, text from bill_events where bill_id = ? order by at, id", id),
    calls: all<{ id: number; status: string; outcome: string | null; promised_date: number | null; summary: string | null; transcript: string; link_sent: number; created_at: number; mode: string }>(
      "select id, status, outcome, promised_date, summary, transcript, link_sent, created_at, mode from calls where bill_id = ? order by created_at desc",
      id,
    ).map((k) => ({ ...k, transcript: JSON.parse(k.transcript) })),
    pay_url: `${baseUrl()}/pay/${b.pay_token}`,
    upi_uri: upiUri(b.total_paise, `Bill ${b.number}`),
  };
}

export interface BillListRow {
  id: number; number: string; customer_id: number | null; customer_name: string | null; total_paise: number;
  status: string; created_at: number; due_date: number | null; paid_at: number | null; last_call: string | null;
}

export function listBills(status?: string): BillListRow[] {
  const where = status && status !== "all" ? "and b.status = ?" : "";
  const params = status && status !== "all" ? [status] : [];
  return all<BillListRow>(
    `select b.id, b.number, b.customer_id, c.name as customer_name, b.total_paise, b.status, b.created_at, b.due_date, b.paid_at,
       (select k.outcome from calls k where k.bill_id = b.id order by k.created_at desc limit 1) as last_call
       from bills b left join customers c on c.id = b.customer_id where b.undone = 0 ${where}
      order by case b.status when 'overdue' then 0 when 'pending' then 1 else 2 end, b.created_at desc`,
    ...params,
  );
}

export function createBill(opts: {
  customerId: number | null; items: BillItem[]; gstNumber?: string | null; gstRate?: number; dueDays?: number;
  userId: number | null; recurringId?: number | null; dueDate?: number | null; createdAt?: number;
}): Bill {
  const subtotal = opts.items.reduce((s, i) => s + i.total_paise, 0);
  const gst = opts.gstNumber ? Math.round(subtotal * (opts.gstRate ?? 0.05)) : 0;
  const created = opts.createdAt ?? now();
  const due = opts.dueDate ?? istDayStart(today() + (opts.dueDays ?? 7));
  const token = crypto.randomBytes(9).toString("base64url");
  const id = tx(() => {
    const { id } = run(
      `insert into bills (number, customer_id, items, subtotal_paise, gst_paise, total_paise, gst_number, due_date, status, pay_token,
         created_by, created_at, recurring_id) values (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`,
      nextNumber(), opts.customerId, JSON.stringify(opts.items), subtotal, gst, subtotal + gst, opts.gstNumber || null, due, token,
      opts.userId, created, opts.recurringId ?? null,
    );
    event(id, "created", opts.recurringId ? "Created from recurring due" : "Bill created", created);
    return id;
  });
  emit({ type: "bill", id, status: "pending" });
  return getBill(id)!;
}

export function markPaid(id: number, method: "upi_link" | "cash" | "upi" | "manual", by?: string): Bill {
  const b = getBill(id);
  if (!b) throw new Error("Bill not found");
  if (b.status === "paid") return b;
  if (b.status === "cancelled") throw new Error("Cancelled bill");
  tx(() => {
    const t = now();
    run("update bills set status = 'paid', paid_at = ? where id = ?", t, id);
    run(
      "insert into payments (customer_id, amount_paise, method, paid_at, label, category, bill_id) values (?, ?, ?, ?, ?, ?, ?)",
      b.customer_id, b.total_paise, method, t, `Bill ${b.number}`, "Bill payment", id,
    );
    event(id, "paid", method === "upi_link" ? "Paid by UPI · auto-matched" : `Marked paid${by ? ` (${by})` : ""}`, t);
  });
  emit({ type: "bill", id, status: "paid" });
  emit({ type: "payment", customerId: b.customer_id, amount: b.total_paise });
  return getBill(id)!;
}

export function cancelBill(id: number): Bill {
  const b = getBill(id);
  if (!b) throw new Error("Bill not found");
  if (b.status === "paid") throw new Error("A paid bill can't be cancelled");
  run("update bills set status = 'cancelled' where id = ?", id);
  event(id, "cancelled", "Bill cancelled");
  emit({ type: "bill", id, status: "cancelled" });
  return getBill(id)!;
}

export function whatsappText(b: Bill): string {
  const c = b.customer_id ? getCustomer(b.customer_id) : undefined;
  const shop = getSetting("shop_name", "Hisaab Bolo");
  const lines = b.items.map((i) => `• ${i.name} × ${i.qty}${i.unit ? " " + i.unit : ""} = ${inr(i.total_paise)}`).join("\n");
  return `Namaste ${c ? c.name.split(" ")[0] + " ji" : ""}, ${shop} se aapka bill ${b.number}:\n${lines}\n` +
    `${b.gst_paise ? `GST: ${inr(b.gst_paise)}\n` : ""}Total: ${inr(b.total_paise)}\n` +
    `UPI se pay karein: ${baseUrl()}/pay/${b.pay_token}\nDhanyavaad!`;
}

export function whatsappLink(phone: string | null, text: string): string {
  const to = phone ? `91${phone.replace(/\D/g, "").slice(-10)}` : "";
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}

/** Mark a bill as sent. WhatsApp opens on the owner's phone with the text filled in; email goes out
 * through Resend when it is set up. */
export async function sendBill(id: number, via: "whatsapp" | "email"): Promise<{ whatsapp_url?: string; emailed?: boolean; note?: string }> {
  const b = getBill(id);
  if (!b) throw new Error("Bill not found");
  const c = b.customer_id ? getCustomer(b.customer_id) : undefined;
  if (via === "email") {
    const to = emailFor(c?.email);
    if (!to) return { note: "This customer has no email." };
    if (!emailConfigured()) {
      event(id, "sent", "Email ready (not sent: RESEND_API_KEY is not set)");
      return { emailed: false, note: "Email key is not set" };
    }
    await sendEmail(to, `Bill ${b.number} from ${getSetting("shop_name")}: ${inr(b.total_paise)}`, billEmailHtml(b, to), [await qrAttachment(upiUri(b.total_paise, `Bill ${b.number}`))]);
    run("update bills set sent_via = 'email' where id = ?", id);
    event(id, "sent", `Bill sent by email${c?.email ? ` (${c.email})` : ""}`);
    emit({ type: "bill", id });
    return { emailed: true };
  }
  run("update bills set sent_via = 'whatsapp' where id = ?", id);
  event(id, "sent", "Bill sent on WhatsApp");
  emit({ type: "bill", id });
  return { whatsapp_url: whatsappLink(c?.phone ?? null, whatsappText(b)) };
}

export function billEmailHtml(b: Bill, to: string, kind: "bill" | "reminder" = "bill"): string {
  const shop = getSetting("shop_name");
  const c = b.customer_id ? getCustomer(b.customer_id) : undefined;
  const hi = `Hi ${c ? c.name.split(" ")[0] : "there"}`;
  const rows = b.items.map((i) => ({ name: `${i.name}${i.qty !== 1 ? ` × ${i.qty}${i.unit ? " " + i.unit : ""}` : ""}`, amount: inr(i.total_paise) }));
  if (b.gst_paise) rows.push({ name: `GST${b.gst_number ? ` · GSTIN ${b.gst_number}` : ""}`, amount: inr(b.gst_paise) });
  return paymentEmailHtml({
    to: c?.email || c?.name || to,
    heading: kind === "reminder" ? `Reminder: ${inr(b.total_paise)} due to ${shop}` : `${inr(b.total_paise)} bill from ${shop}`,
    lead: kind === "reminder" ? `${hi}, bill #${b.number} is still due. Pay in one tap or scan:` : `${hi}, here is your bill #${b.number}. Pay in one tap or scan:`,
    payUrl: `${baseUrl()}/pay/${b.pay_token}`, amount: inr(b.total_paise), upiId: merchantUpi(), rows,
    footer: `Bill ${b.number} · ${fmtDate(b.created_at)}${b.due_date ? ` · due ${fmtDate(b.due_date)}` : ""} · sent by ${shop} via Hisaab Bolo`,
  });
}

export async function remindBill(id: number): Promise<{ whatsapp_url?: string; emailed?: boolean }> {
  const b = getBill(id);
  if (!b || !["pending", "overdue"].includes(b.status)) throw new Error("Only unpaid bills get reminders");
  const c = b.customer_id ? getCustomer(b.customer_id) : undefined;
  run("update bills set reminded_at = ? where id = ?", now(), id);
  const text = `Namaste ${c ? c.name.split(" ")[0] + " ji" : ""}, ${getSetting("shop_name")} se yaad dila rahe hain: bill ${b.number} ka ${inr(b.total_paise)} baaki hai. Pay karein: ${baseUrl()}/pay/${b.pay_token}`;
  let emailed = false;
  const to = emailFor(c?.email);
  if (to && emailConfigured()) {
    await sendEmail(to, `Reminder: bill ${b.number} (${inr(b.total_paise)})`, billEmailHtml(b, to, "reminder"), [await qrAttachment(upiUri(b.total_paise, `Bill ${b.number}`))]);
    emailed = true;
  }
  event(id, "reminder", emailed ? "Reminder sent by email" : "Reminder sent on WhatsApp");
  emit({ type: "bill", id });
  return { whatsapp_url: whatsappLink(c?.phone ?? null, text), emailed };
}

/** A payment link for whatever a customer owes (udhaar + unpaid bills), used by reminder calls. */
export function customerPayLink(customerId: number): { token: string; url: string; amount_paise: number } {
  const due = customerDue(customerId);
  const amount = due?.total_paise ?? 0;
  const existing = one<{ token: string; amount_paise: number }>(
    "select token, amount_paise from pay_links where customer_id = ? and status = 'open' order by created_at desc limit 1",
    customerId,
  );
  if (existing && existing.amount_paise === amount) return { token: existing.token, url: `${baseUrl()}/pay/c/${existing.token}`, amount_paise: amount };
  const token = crypto.randomBytes(9).toString("base64url");
  run("insert into pay_links (token, customer_id, amount_paise, created_at) values (?, ?, ?, ?)", token, customerId, amount, now());
  return { token, url: `${baseUrl()}/pay/c/${token}`, amount_paise: amount };
}

export function payCustomerLink(token: string): { customer_id: number; amount_paise: number } {
  const link = one<{ token: string; customer_id: number; amount_paise: number; status: string }>("select * from pay_links where token = ?", token);
  if (!link) throw new Error("Link not found");
  if (link.status === "paid") return link;
  tx(() => {
    const t = now();
    // Unpaid bills first (oldest first), then udhaar.
    let left = link.amount_paise;
    const bills = all<{ id: number; total_paise: number; number: string }>(
      "select id, total_paise, number from bills where customer_id = ? and status in ('pending','overdue') and undone = 0 order by created_at",
      link.customer_id,
    );
    for (const b of bills) {
      if (left < b.total_paise) break;
      left -= b.total_paise;
      run("update bills set status = 'paid', paid_at = ? where id = ?", t, b.id);
      run("insert into payments (customer_id, amount_paise, method, paid_at, label, category, bill_id) values (?, ?, 'upi_link', ?, ?, 'Bill payment', ?)",
        link.customer_id, b.total_paise, t, `Bill ${b.number}`, b.id);
      event(b.id, "paid", "UPI se paid · auto-matched", t);
      emit({ type: "bill", id: b.id, status: "paid" });
    }
    if (left > 0) {
      run("insert into ledger (customer_id, kind, amount_paise, note, created_by, created_at) values (?, 'payment', ?, 'UPI link', null, ?)",
        link.customer_id, left, t);
      run("insert into payments (customer_id, amount_paise, method, paid_at, label, category) values (?, ?, 'upi_link', ?, 'Credit repaid', 'Credit payment')",
        link.customer_id, left, t);
    }
    run("update pay_links set status = 'paid', paid_at = ? where token = ?", t, token);
  });
  emit({ type: "payment", customerId: link.customer_id, amount: link.amount_paise });
  emit({ type: "ledger", customerId: link.customer_id });
  return link;
}

/** Bills whose due date (plus grace) has passed become overdue and get exactly one reminder. */
export function markOverdue(): number[] {
  const t = now();
  const rows = all<{ id: number; due_date: number; grace: number | null }>(
    `select b.id, b.due_date, r.grace_days as grace from bills b left join recurring r on r.id = b.recurring_id
      where b.status = 'pending' and b.undone = 0 and b.due_date is not null`,
  ).filter((r) => r.due_date + ((r.grace ?? 0) + 1) * DAY <= t);
  for (const r of rows) {
    run("update bills set status = 'overdue', reminded_at = ? where id = ?", t, r.id);
    event(r.id, "overdue", "Past due date. Sent the customer a reminder.", t);
    emit({ type: "bill", id: r.id, status: "overdue" });
  }
  return rows.map((r) => r.id);
}
