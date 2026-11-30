import "server-only";
import crypto from "node:crypto";
import { all, getSetting, one, run } from "./db";
import { now, today } from "./clock";
import { emit } from "./events";
import { customerDue, getCustomer } from "./customers";
import { baseUrl, customerPayLink, merchantUpi, upiUri } from "./bills";
import { emailConfigured, emailFor, paymentEmailHtml, qrAttachment, sendEmail } from "./email";
import { inr } from "./money";
import { istDayStart, istHour, istWeekday, fmtDate } from "./time";

/**
 * Reminder calls to customers and quote calls to suppliers.
 *
 * CALL_MODE=sarvam places real phone calls through a Sarvam voice agent over Twilio (see docs/CALLS.md);
 * Sarvam posts the outcome to /api/webhooks/sarvam when the call ends. Without those keys the app runs
 * "demo calls": the same call card, with a scripted conversation, clearly marked as a demo.
 */

export type CallKind = "customer" | "supplier";
export interface Line { role: "agent" | "customer" | "supplier"; text: string }
export interface CallRow {
  id: number; kind: CallKind; customer_id: number | null; supplier_id: number | null; bill_id: number | null;
  quote_request_id: number | null; amount_paise: number | null; status: string; outcome: string | null;
  promised_date: number | null; summary: string | null; transcript: string; link_sent: number; mode: string;
  attempt_id: string | null; call_token: string | null; created_at: number; ended_at: number | null;
}

export function realCallsConfigured(kind: CallKind): boolean {
  if (process.env.CALL_MODE !== "sarvam") return false;
  const base = ["SARVAM_AGENTS_API_KEY", "SARVAM_ORG_ID", "SARVAM_WORKSPACE_ID", "SARVAM_CONNECTION_ID", "SARVAM_AGENT_PHONE", "PUBLIC_BASE_URL"];
  const app = kind === "customer" ? "SARVAM_APP_ID" : "SARVAM_SUPPLIER_APP_ID";
  return [...base, app].every((k) => Boolean(process.env[k]));
}

export function withinCallHours(): boolean {
  const h = istHour(now());
  return h >= Number(getSetting("call_start_hour", "9")) && h < Number(getSetting("call_end_hour", "21"));
}

function e164(phone: string | null | undefined): string | null {
  const d = (phone ?? "").replace(/\D/g, "");
  if (d.length === 10) return `+91${d}`;
  if (d.length >= 11 && d.length <= 15) return `+${d}`;
  return null;
}

/** On a Twilio trial only verified numbers can be called. DEMO_CALL_PHONES maps names to real phones,
 * e.g. "Ramesh Sharma=+9198xxxxxxxx,Agarwal Traders=+9197xxxxxxxx"; DEMO_CUSTOMER_PHONE catches the rest. */
function deliveredTo(name: string, phone: string | null): string | null {
  const map = new Map(
    (process.env.DEMO_CALL_PHONES || "").split(",").map((p) => p.split("=").map((x) => x.trim())).filter((p) => p.length === 2) as [string, string][],
  );
  return e164(map.get(name) ?? process.env.DEMO_CUSTOMER_PHONE ?? phone);
}

async function placeSarvamCall(appId: string, to: string, variables: Record<string, string>, metadata: Record<string, string>): Promise<string> {
  const e = process.env;
  const url = `https://apps.sarvam.ai/api/outbounds/v1/orgs/${e.SARVAM_ORG_ID}/workspaces/${e.SARVAM_WORKSPACE_ID}/outbounds`;
  const appConfig: Record<string, unknown> = {
    app_id: appId,
    app_version: e.SARVAM_APP_VERSION ? Number(e.SARVAM_APP_VERSION) : undefined,
    connection_config: { connection_id: e.SARVAM_CONNECTION_ID, agent_phone_number: e.SARVAM_AGENT_PHONE },
    agent_variables: variables,
  };
  if (e.SARVAM_CALL_LANGUAGE) appConfig.app_overrides = { initial_language_name: e.SARVAM_CALL_LANGUAGE };
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": e.SARVAM_AGENTS_API_KEY! },
    body: JSON.stringify({
      app_config: appConfig,
      user_config: { user_phone_number: to },
      webhook_config: { url: `${baseUrl()}/api/webhooks/sarvam?token=${encodeURIComponent(webhookSecret())}`, metadata },
    }),
  });
  if (!res.ok) throw new Error(`Sarvam refused the call (${res.status}): ${(await res.text()).slice(0, 200)}`);
  const body = (await res.json()) as { attempt_id?: string };
  if (!body.attempt_id) throw new Error("Sarvam didn't return a call id");
  return body.attempt_id;
}

export function webhookSecret(): string {
  return process.env.CALL_WEBHOOK_SECRET || process.env.SARVAM_WEBHOOK_SECRET || "hisaab-bolo-call-webhook";
}

export function getCall(id: number): (Omit<CallRow, "transcript"> & { transcript: Line[]; name: string | null }) | null {
  const r = one<CallRow>("select * from calls where id = ?", id);
  if (!r) return null;
  const name = r.customer_id
    ? one<{ name: string }>("select name from customers where id = ?", r.customer_id)?.name ?? null
    : one<{ name: string }>("select name from suppliers where id = ?", r.supplier_id ?? 0)?.name ?? null;
  return { ...r, transcript: JSON.parse(r.transcript) as Line[], name };
}

export function callsFor(ids: number[]) {
  return ids.map((id) => getCall(id)).filter(Boolean);
}

function appendLine(id: number, line: Line): void {
  const r = one<{ transcript: string }>("select transcript from calls where id = ?", id);
  if (!r) return;
  const t = JSON.parse(r.transcript) as Line[];
  t.push(line);
  run("update calls set transcript = ?, status = 'talking' where id = ?", JSON.stringify(t), id);
  emit({ type: "call", id, status: "talking" });
}

function finish(id: number, patch: { status: string; outcome?: string | null; promised_date?: number | null; summary?: string; link_sent?: boolean }): void {
  run(
    "update calls set status = ?, outcome = ?, promised_date = ?, summary = ?, link_sent = ?, ended_at = ? where id = ?",
    patch.status, patch.outcome ?? null, patch.promised_date ?? null, patch.summary ?? null, patch.link_sent ? 1 : 0, now(), id,
  );
  const c = one<{ bill_id: number | null; kind: string }>("select bill_id, kind from calls where id = ?", id);
  if (c?.bill_id) {
    run("insert into bill_events (bill_id, at, kind, text) values (?, ?, 'call', ?)", c.bill_id, now(),
      `Call: ${patch.summary ?? patch.status}`);
    emit({ type: "bill", id: c.bill_id });
  }
  emit({ type: "call", id, status: patch.status });
}

// ---------------------------------------------------------------------------
// Customer reminder calls
// ---------------------------------------------------------------------------

export async function callCustomer(customerId: number, opts: { billId?: number | null } = {}): Promise<number> {
  const c = getCustomer(customerId);
  if (!c) throw new Error("Customer not found");
  const due = customerDue(customerId);
  const amount = opts.billId
    ? one<{ total_paise: number }>("select total_paise from bills where id = ?", opts.billId)?.total_paise ?? 0
    : due?.total_paise ?? 0;
  // Every real call rings the same test phone, so while one real call is live the others in a batch
  // ("sabko yaad dila do") play as on-screen demo calls instead of ringing it again.
  const busy = one<{ n: number }>("select count(*) as n from calls where mode = 'real' and status in ('ringing','talking') and created_at > ?", now() - 10 * 60_000)!.n > 0;
  const real = realCallsConfigured("customer") && !busy;
  const token = "ct_" + crypto.randomBytes(12).toString("base64url");
  const { id } = run(
    `insert into calls (kind, customer_id, bill_id, amount_paise, status, mode, call_token, created_at)
     values ('customer', ?, ?, ?, 'ringing', ?, ?, ?)`,
    customerId, opts.billId ?? null, amount, real ? "real" : "demo", token, now(),
  );
  emit({ type: "call", id, status: "ringing" });

  if (real) {
    const to = deliveredTo(c.name, c.phone);
    if (!to) {
      finish(id, { status: "failed", summary: "No phone number" });
      return id;
    }
    const bill = opts.billId ? one<{ number: string; due_date: number | null; created_at: number }>("select number, due_date, created_at from bills where id = ?", opts.billId) : undefined;
    const days = due?.oldest_days ?? 0;
    const dueOn = bill?.due_date ?? now() - days * 86_400_000;
    const email = emailConfigured() ? emailFor(c.email) : null;
    try {
      // The same variables as the Sarvam reminder agent (docs/CALLS.md).
      const attempt = await placeSarvamCall(process.env.SARVAM_APP_ID!, to, {
        customer_name: salutation(c.name),
        merchant_name: getSetting("shop_name"),
        invoice_number: bill?.number ?? "khata",
        amount: spokenAmount(amount),
        due_date: fmtDate(dueOn),
        days_overdue: String(days),
        reminder_kind: days > 0 ? "overdue" : "upcoming",
        email_on_file: email ? "yes" : "no",
        email_hint: email ? maskEmail(c.email || email) : "",
        call_token: token,
}, { call_id: String(id), kind: "customer" });
      run("update calls set attempt_id = ? where id = ?", attempt, id);
    } catch (e) {
      finish(id, { status: "failed", summary: (e as Error).message.slice(0, 200) });
    }
    return id;
  }
  runDemoCustomerCall(id, c.id, c.name, amount, due?.oldest_days ?? 0);
  return id;
}

const NOT_A_NAME = new Set(["hotel", "shree", "shri", "sri", "om", "the", "new", "cafe", "restaurant", "mr", "mrs", "ms", "dr"]);
function salutation(name: string): string {
  const w = name.trim().split(/\s+/);
  return NOT_A_NAME.has(w[0].toLowerCase().replace(".", "")) && w.length > 1 ? name : `${w[0]} ji`;
}

function spokenAmount(paise: number): string {
  return `${inr(Math.round(paise / 100) * 100).replace("₹", "")} rupees`;
}

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  return domain ? `${local[0]}${"*".repeat(Math.max(local.length - 1, 1))}@${domain}` : email;
}

function nextWeekday(target: number): number {
  const t = today();
  const dow = istWeekday(now());
  let add = (target - dow + 7) % 7;
  if (add === 0) add = 7;
  return istDayStart(t + add);
}

function runDemoCustomerCall(id: number, customerId: number, name: string, amount: number, days: number): void {
  const shop = getSetting("shop_name");
  const first = `${name.split(" ")[0]} ji`;
  const amt = inr(amount);
  const style = name === "Sunita Rao" ? "link" : name === "Ramesh Sharma" ? "friday" : ["friday", "link", "later", "noanswer"][customerId % 4];
  const script: Line[] = [
    { role: "agent", text: `Namaste ${first}, main ${shop} ki taraf se bol rahi hoon. Aapka ${amt} ka hisaab ${days} din se baaki hai. Kab tak de payenge?` },
  ];
  let outcome: { status: string; outcome?: string; promised_date?: number; summary: string; link_sent?: boolean };
  if (style === "friday") {
    const fri = nextWeekday(5);
    script.push({ role: "customer", text: "Haan haan, yaad hai. Is hafte thoda tight hai, Friday ko de dunga." });
    script.push({ role: "agent", text: `Theek hai ${first}, maine ${fmtDate(fri)} (Friday) note kar liya hai. Dhanyavaad!` });
    outcome = { status: "done", outcome: "will_pay", promised_date: fri, summary: `${name} promised to pay ${amt} on Friday (${fmtDate(fri)}).` };
  } else if (style === "link") {
    script.push({ role: "customer", text: "Arre, bhool gayi thi. Link bhej do, abhi UPI se kar deti hoon." });
    script.push({ role: "agent", text: "Ji, payment link aur QR aapke email pe bhej diya hai. Koi bhi UPI app se pay kar sakti hain." });
    script.push({ role: "customer", text: "Mil gaya, thank you." });
    outcome = { status: "done", outcome: "will_pay", promised_date: istDayStart(today()), summary: `${name} will pay today. Payment link sent.`, link_sent: true };
  } else if (style === "later") {
    const d = istDayStart(today() + 3);
    script.push({ role: "customer", text: "Abhi bahar hoon, teen din mein dukaan aake de dunga." });
    script.push({ role: "agent", text: `Theek hai, ${fmtDate(d)} note kar liya. Dhanyavaad!` });
    outcome = { status: "done", outcome: "will_pay", promised_date: d, summary: `${first} ne ${fmtDate(d)} tak dukaan aake dene ko kaha.` };
  } else {
    script.length = 0;
    outcome = { status: "no_answer", outcome: "no_answer", summary: "No answer. Try again in 3 hours." };
  }
  let delay = 1800;
  for (const line of script) {
    setTimeout(() => appendLine(id, line), delay);
    delay += 1600 + line.text.length * 25;
  }
  setTimeout(() => {
    if (outcome.link_sent) void emailPayLink(customerId).catch((e) => console.error("demo link email failed", (e as Error).message));
    finish(id, outcome);
  }, delay + 600);
}

/** Sarvam's end-of-call webhook. Safe to receive more than once. */
export async function recordSarvamOutcome(payload: Record<string, unknown>): Promise<{ result: string }> {
  const attempt = String(payload.attempt_id ?? "");
  const call = attempt ? one<CallRow>("select * from calls where attempt_id = ?", attempt) : undefined;
  if (!call) return { result: "unmatched" };
  if (["done", "no_answer", "failed"].includes(call.status)) return { result: "duplicate" };
  const status = payload.status === "connected" ? "done" : payload.status === "no_answer" || payload.status === "busy" ? "no_answer" : "failed";
  const vars = (payload.final_agent_variables ?? {}) as Record<string, string>;
  const transcript = ((payload.interaction_transcript ?? []) as { role?: string; en_text?: string; text?: string }[]).map((l) => ({
    role: l.role === "user" ? (call.kind === "supplier" ? "supplier" : "customer") : "agent",
    text: l.en_text ?? l.text ?? "",
  })) as Line[];
  run("update calls set transcript = ? where id = ?", JSON.stringify(transcript), call.id);
  if (call.kind === "supplier") {
    const { recordSupplierQuote } = await import("./suppliers");
    await recordSupplierQuote(call.id, status, vars, transcript);
    return { result: "recorded" };
  }
  const promised = parseDate(vars.promised_date);
  finish(call.id, {
    status, outcome: vars.outcome || (status === "done" ? "no_commitment" : "no_answer"),
    promised_date: promised, summary: vars.summary || (status === "done" ? "Call completed" : "No answer"),
    link_sent: Boolean(call.link_sent),
  });
  return { result: "recorded" };
}

function parseDate(v: string | undefined): number | null {
  if (!v) return null;
  const m = v.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - 5.5 * 3600_000;
}

/** Email a customer their payment link and UPI QR for everything they owe. */
export async function emailPayLink(customerId: number): Promise<string | null> {
  const c = getCustomer(customerId);
  const to = emailFor(c?.email);
  if (!c || !to || !emailConfigured()) return null;
  const link = customerPayLink(customerId);
  const shop = getSetting("shop_name");
  const html = paymentEmailHtml({
    to: c.email || c.name, heading: `${inr(link.amount_paise)} due to ${shop}`,
    lead: `Hi ${c.name.split(" ")[0]}, you have a pending balance at ${shop}. Pay in one tap or scan:`,
    payUrl: link.url, amount: inr(link.amount_paise), upiId: merchantUpi(),
    rows: [{ name: "Balance due (credit + unpaid bills)", amount: inr(link.amount_paise) }],
    footer: `Sent by ${shop} via Hisaab Bolo`,
  });
  await sendEmail(to, `${inr(link.amount_paise)} due to ${shop}`, html, [await qrAttachment(upiUri(link.amount_paise, "Baaki payment"))]);
  return to;
}

/** The voice agent's mid-call tool: the customer wants the payment link now. It goes by email
 * (link + UPI QR), once per call; the reply is what the agent says. */
export async function sendLinkDuringCall(token: string): Promise<{ sent: boolean; message: string }> {
  const call = one<CallRow>("select * from calls where call_token = ?", token);
  if (!call || !call.customer_id || now() - call.created_at > 30 * 60_000) {
    return { sent: false, message: "I can't send the link from here right now; the shop will share it with you." };
  }
  const c = getCustomer(call.customer_id);
  if (call.link_sent) return { sent: true, message: "The payment link is already in your email." };
  try {
    const to = await emailPayLink(call.customer_id);
    if (!to) return { sent: false, message: "There's no email on file, so the shop will share the payment link with you on WhatsApp." };
    run("update calls set link_sent = 1 where id = ?", call.id);
    emit({ type: "call", id: call.id, status: call.status });
    return { sent: true, message: `Done: the payment link and UPI QR are in your email (${maskEmail(c?.email || to)}). You can pay with any UPI app.` };
  } catch (e) {
    console.error("send-link email failed", (e as Error).message);
    return { sent: false, message: "The email didn't go through just now; the shop will share the link with you." };
  }
}

export function recentCalls(limit = 20) {
  return all<{ id: number }>("select id from calls order by created_at desc limit ?", limit).map((r) => getCall(r.id)!);
}

export function staleDemoCalls(): void {
  // A server restart mid-call leaves demo calls "ringing" forever; close them.
  run("update calls set status = 'failed', summary = 'Call dropped' where mode = 'demo' and status in ('ringing','talking') and created_at < ?", now() - 5 * 60_000);
}

