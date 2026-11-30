import "server-only";
import crypto from "node:crypto";
import { all, getSetting, one, run } from "./db";
import { now, today } from "./clock";
import { emit } from "./events";
import type { User } from "./auth";
import { detectLang, normalise, type Lang } from "./lang";
import { findCustomers, findItem, resolveCustomerName, similar, type CustomerMatch } from "./match";
import { ruleParse } from "./parse";
import { aiConfigured, parseWithClaude, translateReply } from "./ai";
import { blankIntent, STAFF_KINDS, type Intent, type Range } from "./intent";
import { join, rangeLabel, say, weekday, type Said } from "./replies";
import { addCustomer, addLedger, allDues, customerDue, getCustomer, paidBetween, recordPayment, updateCustomer, type Due } from "./customers";
import { billView, createBill, sendBill, type BillItem, type BillView } from "./bills";
import { callCustomer, realCallsConfigured, withinCallHours } from "./calls";
import { askToMatch, latestRequestId, placeOrders, quoteRequest, startQuoteRequest, supplierByName, suppliers, type WantLine } from "./suppliers";
import { sumBetween, trend } from "./dashboard";
import { inr } from "./money";
import { istDay, istWeekday, fmtDate } from "./time";

// ---------------------------------------------------------------------------
// What the client gets back for every sentence
// ---------------------------------------------------------------------------

export type Card =
  | { type: "bill"; bill: BillView }
  | { type: "customer"; customer_id: number; name: string; due_paise: number; oldest_days: number; limit_paise: number | null; paid?: { label: string; total_paise: number; count: number } }
  | { type: "stats"; items: { label: string; value: string; sub?: string }[] }
  | { type: "chart"; title: string; points: { label: string; value_paise: number }[] }
  | { type: "dues"; rows: Due[] }
  | { type: "calls"; title: string; ids: number[] }
  | { type: "quotes"; request_id: number }
  | { type: "summary"; title: string; lines: string[] }
  | { type: "examples"; phrases: string[] }
  | { type: "orders"; orders: { supplier: string; total_paise: number; whatsapp_url: string }[] }
  | { type: "approval"; id: number; text: string; status: string };

export interface Turn {
  id: string;
  lang: Lang;
  display: string;
  speech: string;
  cards: Card[];
  confirm?: { yes: string; no: string };
  choices?: { label: string; value: string }[];
  open_url?: string;
  undo?: { action_id: number; until: number };
  engine: "claude" | "basic";
  /** The client should watch this quote request and ask for the summary when it's done. */
  watch_quotes?: number;
}

// ---------------------------------------------------------------------------
// Pending state: one open question per user ("haan?" or "kaunsa Ramesh?")
// ---------------------------------------------------------------------------

type Action =
  | { type: "bill"; customerId: number | null; items: BillItem[]; sendVia: "whatsapp" | "email" | null }
  | { type: "udhaar"; customerId: number; amount: number; viaApproval: boolean; reason?: string }
  | { type: "payment"; customerId: number; amount: number; method: "cash" | "upi" }
  | { type: "limit"; customerId: number; amount: number }
  | { type: "recurring"; customerId: number; amount: number; frequency: "weekly" | "monthly"; day: number }
  | { type: "remind"; customerIds: number[] }
  | { type: "call"; customerId: number }
  | { type: "quotes"; items: WantLine[] }
  | { type: "match"; requestId: number; supplierId: number }
  | { type: "order"; requestId: number }
  | { type: "add_customer"; name: string; phone: string | null; then: Intent | null }
  | { type: "price"; itemId: number; amount: number };

type Pending =
  | { kind: "confirm"; action: Action; question: Said; lang: Lang; intent: Intent }
  | { kind: "choose"; intent: Intent; options: { id: number; name: string }[]; question: Said; lang: Lang }
  | { kind: "price"; intent: Intent; item: string; question: Said; lang: Lang };

function getPending(userId: number): Pending | null {
  const r = one<{ payload: string; created_at: number }>("select payload, created_at from pending where user_id = ?", userId);
  if (!r || now() - r.created_at > 10 * 60_000) return null;
  return JSON.parse(r.payload) as Pending;
}

function setPending(userId: number, p: Pending | null): void {
  if (!p) run("delete from pending where user_id = ?", userId);
  else run(
    "insert into pending (user_id, kind, payload, created_at) values (?, ?, ?, ?) on conflict(user_id) do update set kind = excluded.kind, payload = excluded.payload, created_at = excluded.created_at",
    userId, p.kind, JSON.stringify(p), now(),
  );
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

type Ctx = { user: User; lang: Lang; tl: "hi" | "en"; engine: "claude" | "basic" };

export async function handleUtterance(user: User, text: string): Promise<Turn> {
  const started = Date.now();
  const clean = text.replace(/\s+/g, " ").trim();
  const detected = detectLang(clean);
  const pending = getPending(user.id);
  let ctx: Ctx = { user, lang: detected, tl: detected === "en" ? "en" : "hi", engine: aiConfigured() ? "claude" : "basic" };

  if (clean.replace(/[^\p{L}\p{N}]/gu, "").length < 2) return finish(ctx, say("noise", ctx.tl), [], clean, null, started);

  // A short answer to an open question is handled without a model call.
  const quick = ruleParse(clean);
  let intent: Intent | null = null;
  if (["yes", "no", "undo"].includes(quick.kind) && clean.split(/\s+/).length <= 6) intent = quick;

  if (!intent && pending?.kind === "choose") {
    const picked = pickOption(clean, pending.options);
    if (picked) {
      setPending(user.id, null);
      ctx = { ...ctx, lang: pending.lang, tl: pending.lang === "en" ? "en" : "hi" };
      return withTiming(await build({ ...pending.intent, customer: picked.name }, ctx, picked.id), clean, pending.intent, started);
    }
  }
  if (!intent && pending?.kind === "price") {
    const n = Number(normalise(clean).match(/\d+(\.\d+)?/)?.[0]);
    if (n > 0) {
      setPending(user.id, null);
      const it = findItem(pending.item);
      if (it) run("update items set price_paise = ? where id = ?", Math.round(n * 100), it.id);
      else run("insert into items (name, aliases, unit, price_paise, cost_paise) values (?, '', ?, ?, ?)", titleCase(pending.item), "piece", Math.round(n * 100), Math.round(n * 85));
      return withTiming(await build(pending.intent, { ...ctx, lang: pending.lang, tl: pending.lang === "en" ? "en" : "hi" }), clean, pending.intent, started);
    }
  }

  if (!intent) {
    const ai = await parseWithClaude(clean, pending ? pending.question.display : null);
    if (ai) {
      intent = ai.intent;
      ctx = { ...ctx, lang: ai.lang, tl: ai.lang === "en" ? "en" : "hi" };
    } else {
      intent = quick;
      ctx = { ...ctx, engine: "basic" };
    }
  }

  // Answers to "haan?" questions.
  if (intent.kind === "yes" || intent.kind === "no") {
    if (!pending) return finish(ctx, say("nothing_pending", ctx.tl), [], clean, intent, started);
    const pctx = { ...ctx, lang: pending.lang, tl: (pending.lang === "en" ? "en" : "hi") as "hi" | "en" };
    if (intent.kind === "no") {
      setPending(user.id, null);
      return finish(pctx, say("cancelled", pctx.tl), [], clean, intent, started);
    }
    if (pending.kind === "confirm") {
      if (intent.amount != null && "amount" in pending.action) {
        // "nahi, 430": correct the amount and ask again.
        const corrected = { ...pending.intent, amount: intent.amount };
        setPending(user.id, null);
        const again = await build(corrected, pctx, "customerId" in pending.action ? (pending.action as { customerId: number }).customerId : undefined);
        return withTiming({ ...again, display: `${say("updated_amount", pctx.tl, { amount: inr(intent.amount * 100) }).display} ${again.display}`, speech: `${say("updated_amount", pctx.tl, { amount: inr(intent.amount * 100) }).speech} ${again.speech}` }, clean, intent, started);
      }
      setPending(user.id, null);
      return withTiming(await execute(pending.action, pctx, pending.intent), clean, intent, started);
    }
    return finish(pctx, pending.question, [], clean, intent, started, choicesFor(pending));
  }

  if (intent.kind === "undo") return withTiming(undoLast(ctx), clean, intent, started);

  setPending(user.id, null);
  const turn = await build(intent, ctx);
  return withTiming(turn, clean, intent, started);
}

function choicesFor(p: Pending): Turn["choices"] {
  return p.kind === "choose" ? p.options.map((o) => ({ label: o.name, value: o.name })) : undefined;
}

function pickOption(text: string, options: { id: number; name: string }[]): { id: number; name: string } | null {
  const t = normalise(text);
  const ord: Record<string, number> = { pehla: 0, pehle: 0, first: 0, "1": 0, doosra: 1, dusra: 1, second: 1, "2": 1, teesra: 2, third: 2, "3": 2 };
  for (const [w, i] of Object.entries(ord)) if (new RegExp(`\\b${w}\\b`).test(t) && options[i]) return options[i];
  let best: { o: { id: number; name: string }; s: number } | null = null;
  for (const o of options) {
    const parts = normalise(o.name).split(" ");
    for (const tok of t.split(" ")) {
      for (const p of parts) {
        const s = similar(tok, p);
        // A token that matches every option (the shared first name) doesn't decide anything.
        const shared = options.every((x) => normalise(x.name).split(" ").some((q) => similar(tok, q) >= 0.85));
        if (!shared && s >= 0.8 && s > (best?.s ?? 0)) best = { o, s };
      }
    }
  }
  return best?.o ?? null;
}

async function finishAsync(ctx: Ctx, said: Said): Promise<Said> {
  if (ctx.lang === "hi" || ctx.lang === "en") return said;
  // Other languages: the voice speaks the translation, the screen stays English.
  const t = await translateReply(said, ctx.lang);
  return t ? { display: said.display, speech: t.speech } : said;
}

function withTiming(turn: Turn, text: string, intent: Intent | null, started: number): Turn {
  run("insert into agent_log (user_id, text, intent, reply, lang, engine, ms, created_at) values (?, ?, ?, ?, ?, ?, ?, ?)",
    null, text, intent ? JSON.stringify(intent) : null, turn.display, turn.lang, turn.engine, Date.now() - started, now());
  return turn;
}

function finish(ctx: Ctx, said: Said, cards: Card[], text: string, intent: Intent | null, started: number, choices?: Turn["choices"]): Turn {
  return withTiming(turnOf(ctx, said, cards, { choices }), text, intent, started);
}

function turnOf(ctx: Ctx, said: Said, cards: Card[] = [], extra: Partial<Turn> = {}): Turn {
  return { id: crypto.randomUUID(), lang: ctx.lang, display: said.display, speech: said.speech, cards, engine: ctx.engine, ...extra };
}

async function reply(ctx: Ctx, said: Said, cards: Card[] = [], extra: Partial<Turn> = {}): Promise<Turn> {
  return turnOf(ctx, await finishAsync(ctx, said), cards, extra);
}

async function ask(ctx: Ctx, action: Action, intent: Intent, said: Said, cards: Card[] = []): Promise<Turn> {
  const final = await finishAsync(ctx, said);
  setPending(ctx.user.id, { kind: "confirm", action, question: final, lang: ctx.lang, intent });
  const yes = "Yes";
  const no = "No";
  return turnOf(ctx, final, cards, { confirm: { yes, no } });
}

// ---------------------------------------------------------------------------
// Building an action from an intent (reads run straight away; writes ask first)
// ---------------------------------------------------------------------------

function titleCase(s: string): string {
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

/** First name, unless another customer shares it (then the full name, so "Ramesh" is never ambiguous). */
function first(name: string): string {
  const f = name.split(" ")[0];
  const shared = all<{ name: string }>("select name from customers where merged_into is null").filter((c) => c.name.split(" ")[0].toLowerCase() === f.toLowerCase()).length;
  return shared > 1 ? name : f;
}

async function resolveCustomer(intent: Intent, ctx: Ctx, forced?: number): Promise<{ id: number; name: string } | Turn> {
  if (forced) {
    const c = getCustomer(forced);
    if (c) return { id: c.id, name: c.name };
  }
  if (!intent.customer) return reply(ctx, say("need_customer", ctx.tl));
  let matches: CustomerMatch[] = resolveCustomerName(intent.customer);
  if (!matches.length) matches = findCustomers(intent.customer).matches;
  if (matches.length === 1) return { id: matches[0].id, name: matches[0].name };
  if (matches.length > 1) {
    const options = matches.slice(0, 4).map((m) => ({ id: m.id, name: m.name }));
    const firstName = options[0].name.split(" ")[0];
    const rest = options.map((o) => o.name.split(" ").slice(1).join(" ") || o.name);
    const list = ctx.tl === "en" ? { display: rest.join(" or "), speech: rest.join(" or ") } : { display: rest.join(" or "), speech: rest.join(" या ") };
    const q = await finishAsync(ctx, say("which_customer", ctx.tl, { first: firstName, options: list }));
    setPending(ctx.user.id, { kind: "choose", intent, options, question: q, lang: ctx.lang });
    return turnOf(ctx, q, [], { choices: options.map((o) => ({ label: o.name, value: o.name })) });
  }
  // Nobody by that name: offer to add them, then carry on with what was asked.
  const name = titleCase(intent.customer);
  return ask(ctx, { type: "add_customer", name, phone: intent.phone, then: intent }, intent, say("customer_not_found", ctx.tl, { name }));
}

function isTurn(x: unknown): x is Turn {
  return typeof x === "object" && x !== null && "display" in x && "speech" in x;
}

function rangeDays(r: Range | null): { from: number; to: number; preset: string; n: number | null } {
  const t = today();
  const preset = r?.preset ?? "today";
  const n = r?.n ?? null;
  const dow = (istWeekday(now()) + 6) % 7; // Monday = 0
  const d = new Date(now() + 19_800_000);
  const monthStart = istDay(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - 19_800_000 + 3_600_000);
  switch (preset) {
    case "yesterday": return { from: t - 1, to: t - 1, preset, n };
    case "this_week": return { from: t - dow, to: t, preset, n };
    case "last_week": return { from: t - dow - 7, to: t - dow - 1, preset, n };
    case "this_month": return { from: monthStart, to: t, preset, n };
    case "last_month": {
      const lmStart = istDay(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1) - 19_800_000 + 3_600_000);
      return { from: lmStart, to: monthStart - 1, preset, n };
    }
    case "last_n_days": return { from: t - Math.max(1, n ?? 7) + 1, to: t, preset, n: n ?? 7 };
    case "last_n_months": {
      const m = Math.max(1, n ?? 1);
      const start = istDay(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - m, d.getUTCDate()) - 19_800_000 + 3_600_000);
      return { from: start, to: t, preset, n: m };
    }
    default: return { from: t, to: t, preset: "today", n: null };
  }
}

function customerCard(id: number, paid?: { label: string; total_paise: number; count: number }): Card {
  const d = customerDue(id)!;
  return { type: "customer", customer_id: id, name: d.name, due_paise: d.total_paise, oldest_days: d.oldest_days, limit_paise: d.credit_limit_paise, paid };
}

async function build(intent: Intent, ctx: Ctx, customerId?: number): Promise<Turn> {
  const { user, tl } = ctx;
  if (user.role === "staff" && !STAFF_KINDS.has(intent.kind)) return reply(ctx, say("staff_denied", tl));
  const prefix = intent.multiple ? say("one_at_a_time", tl) : null;
  const withPrefix = (t: Turn): Turn => (prefix ? { ...t, display: `${prefix.display} ${t.display}`, speech: `${prefix.speech} ${t.speech}` } : t);

  switch (intent.kind) {
    case "help":
      return reply(ctx, say("help", tl), [{ type: "examples", phrases: examplePhrases(user.role) }]);
    case "off_topic":
      return reply(ctx, say("off_topic", tl));
    case "unclear":
      return reply(ctx, say("unclear", tl), [{ type: "examples", phrases: examplePhrases(user.role).slice(0, 3) }]);

    case "sales": {
      const r = rangeDays(intent.range);
      const s = sumBetween(r.from, r.to);
      const label = rangeLabel(r.preset, r.n, tl);
      const said = s.count ? say("sales", tl, { label, total: inr(s.total), count: s.count }) : say("sales_none", tl, { label });
      const cards: Card[] = [{ type: "stats", items: [{ label: label.display, value: inr(s.total) }, { label: tl === "en" ? "Payments" : "Payments", value: String(s.count) }] }];
      const days = r.to - r.from + 1;
      if (days > 1) {
        const pts = trend(Math.min(days + (today() - r.to), 90)).filter((p) => istDay(p.day) >= r.from && istDay(p.day) <= r.to);
        cards.push({ type: "chart", title: label.display, points: pts.map((p) => ({ label: fmtDate(p.day), value_paise: p.total_paise })) });
      }
      return withPrefix(await reply(ctx, said, cards));
    }

    case "customer_summary": {
      const c = await resolveCustomer(intent, ctx, customerId);
      if (isTurn(c)) return c;
      const r = rangeDays(intent.range ?? { preset: "last_n_days", n: 30 });
      const p = paidBetween(c.id, r.from, r.to);
      const label = rangeLabel(r.preset, r.n, tl);
      const lower = { display: label.display.toLowerCase(), speech: label.speech };
      const said = p.count ? say("cust_summary", tl, { name: first(c.name), label: lower, total: inr(p.total), count: p.count }) : say("cust_summary_none", tl, { name: first(c.name), label: lower });
      const due = customerDue(c.id)!;
      const full = due.total_paise > 0 ? join(said, say("cust_due", tl, { name: first(c.name), due: inr(due.total_paise), days: due.oldest_days })) : said;
      return withPrefix(await reply(ctx, full, [customerCard(c.id, { label: label.display, total_paise: p.total, count: p.count })]));
    }

    case "customer_due": {
      const c = await resolveCustomer(intent, ctx, customerId);
      if (isTurn(c)) return c;
      const d = customerDue(c.id)!;
      const said = d.total_paise > 0 ? say("cust_due", tl, { name: first(c.name), due: inr(d.total_paise), days: d.oldest_days }) : say("cust_due_none", tl, { name: first(c.name) });
      return reply(ctx, said, [customerCard(c.id)]);
    }

    case "list_dues": {
      const rows = allDues(intent.min_days ?? 0);
      if (!rows.length) return reply(ctx, say("dues_none", tl));
      const total = rows.reduce((s, r) => s + r.total_paise, 0);
      const oldest = [...rows].sort((a, b) => b.oldest_days - a.oldest_days)[0];
      return reply(ctx, say("dues_list", tl, { count: rows.length, total: inr(total), name: oldest.name, days: oldest.oldest_days }), [{ type: "dues", rows }]);
    }

    case "create_bill": {
      if (!intent.items.length) return reply(ctx, say("unclear", tl));
      let cust: { id: number; name: string } | null = null;
      if (intent.customer || customerId) {
        const c = await resolveCustomer(intent, ctx, customerId);
        if (isTurn(c)) return c;
        cust = c;
      }
      const lines: BillItem[] = [];
      for (const w of intent.items) {
        const it = findItem(w.name);
        if (!it) {
          const q = await finishAsync(ctx, say("ask_price", tl, { item: titleCase(w.name) }));
          setPending(user.id, { kind: "price", intent: { ...intent, customer: cust?.name ?? intent.customer }, item: w.name, question: q, lang: ctx.lang });
          return turnOf(ctx, q);
        }
        const qty = w.qty || 1;
        lines.push({ name: it.name, qty, unit: it.unit, price_paise: it.price_paise, total_paise: Math.round(it.price_paise * qty) });
      }
      const total = lines.reduce((s, l) => s + l.total_paise, 0);
      const preview: Card = { type: "summary", title: cust ? `Bill · ${cust.name}` : "Bill", lines: [...lines.map((l) => `${l.name} × ${fmtQty(l.qty)} ${l.unit} = ${inr(l.total_paise)}`), `Total ${inr(total)}`] };
      const sendVia = cust ? (intent.send_via === "email" && getCustomer(cust.id)?.email ? "email" : "whatsapp") : null;
      const said = !cust
        ? say("bill_ready_walkin", tl, { total: inr(total) })
        : sendVia === "email" ? say("bill_ready_email", tl, { name: honor(cust.name, tl), total: inr(total) })
        : say("bill_ready", tl, { name: honor(cust.name, tl), total: inr(total) });
      return withPrefix(await ask(ctx, { type: "bill", customerId: cust?.id ?? null, items: lines, sendVia }, { ...intent, customer: cust?.name ?? null }, said, [preview]));
    }

    case "add_udhaar": {
      const c = await resolveCustomer(intent, ctx, customerId);
      if (isTurn(c)) return c;
      if (!intent.amount || intent.amount <= 0) return reply(ctx, say("need_amount", tl));
      const amount = Math.round(intent.amount * 100);
      const due = customerDue(c.id)!;
      const newTotal = due.total_paise + amount;
      const limit = due.credit_limit_paise;
      const crosses = limit != null && newTotal > limit;
      const staffCap = Number(getSetting("staff_udhaar_limit_paise", "100000"));
      const fixed = { ...intent, customer: c.name };
      if (user.role === "staff" && (crosses || amount > staffCap)) {
        const reason = crosses
          ? (tl === "en" ? { display: `takes ${first(c.name)} past the ${inr(limit!)} limit`, speech: `takes ${first(c.name)} past the ${inr(limit!)} limit` } : { display: `takes ${first(c.name)} past the ${inr(limit!)} limit`, speech: `${first(c.name)} का ${inr(limit!)} limit cross करेगा` })
          : (tl === "en" ? { display: `is more than the ${inr(staffCap)} staff limit`, speech: `is more than the ${inr(staffCap)} staff limit` } : { display: `is more than the ${inr(staffCap)} staff limit`, speech: `${inr(staffCap)} के staff limit से ज़्यादा है` });
        return withPrefix(await ask(ctx, { type: "udhaar", customerId: c.id, amount, viaApproval: true, reason: reason.display }, fixed, say("udhaar_needs_owner", tl, { reason }), [customerCard(c.id)]));
      }
      const said = crosses
        ? say("udhaar_limit", tl, { name: first(c.name), limit: inr(limit!), total: inr(newTotal) })
        : say("udhaar_confirm", tl, { name: first(c.name), amount: inr(amount), total: inr(newTotal) });
      return withPrefix(await ask(ctx, { type: "udhaar", customerId: c.id, amount, viaApproval: false }, fixed, said, [customerCard(c.id)]));
    }

    case "record_payment": {
      const c = await resolveCustomer(intent, ctx, customerId);
      if (isTurn(c)) return c;
      if (!intent.amount || intent.amount <= 0) return reply(ctx, say("need_amount", tl));
      const amount = Math.round(intent.amount * 100);
      return withPrefix(await ask(ctx, { type: "payment", customerId: c.id, amount, method: intent.method ?? "upi" }, { ...intent, customer: c.name },
        say("payment_confirm", tl, { name: first(c.name), amount: inr(amount) }), [customerCard(c.id)]));
    }

    case "set_limit": {
      const c = await resolveCustomer(intent, ctx, customerId);
      if (isTurn(c)) return c;
      if (!intent.amount || intent.amount <= 0) return reply(ctx, say("need_amount", tl));
      const amount = Math.round(intent.amount * 100);
      return ask(ctx, { type: "limit", customerId: c.id, amount }, { ...intent, customer: c.name }, say("limit_confirm", tl, { name: first(c.name), amount: inr(amount) }), [customerCard(c.id)]);
    }

    case "set_recurring": {
      const c = await resolveCustomer(intent, ctx, customerId);
      if (isTurn(c)) return c;
      if (!intent.amount || intent.amount <= 0) return reply(ctx, say("need_amount", tl));
      const amount = Math.round(intent.amount * 100);
      const freq = intent.frequency ?? "monthly";
      const day = intent.day ?? (freq === "monthly" ? 1 : 1);
      const said = freq === "monthly"
        ? say("recurring_confirm_m", tl, { name: first(c.name), day, amount: inr(amount) })
        : say("recurring_confirm_w", tl, { name: first(c.name), weekday: weekday(day % 7, tl), amount: inr(amount) });
      return ask(ctx, { type: "recurring", customerId: c.id, amount, frequency: freq, day }, { ...intent, customer: c.name }, said);
    }

    case "remind_dues": {
      const minDays = intent.min_days ?? 15;
      const rows = allDues(minDays).filter((d) => !d.do_not_call);
      if (!rows.length) return reply(ctx, say("remind_none", tl, { days: minDays }));
      if (!withinCallHours()) return reply(ctx, say("call_hours", tl, { start: getSetting("call_start_hour", "9"), end: getSetting("call_end_hour", "21") }));
      const names = rows.map((r) => `${r.name} ${inr(r.total_paise)}`).join(", ");
      const total = rows.reduce((s, r) => s + r.total_paise, 0);
      const head = `${rows.length} people`;
      const headS = tl === "en" ? `${rows.length} people` : `${rows.length} लोग हैं`;
      const said = say("remind_confirm", tl, { names: { display: `${head}: ${names}`, speech: `${headS}: ${names}` }, total: inr(total) });
      return withPrefix(await ask(ctx, { type: "remind", customerIds: rows.map((r) => r.customer_id) }, intent, said, [{ type: "dues", rows }]));
    }

    case "call_customer": {
      const c = await resolveCustomer(intent, ctx, customerId);
      if (isTurn(c)) return c;
      const d = customerDue(c.id)!;
      if (d.total_paise <= 0) return reply(ctx, say("call_no_due", tl, { name: first(c.name) }));
      if (d.do_not_call) return reply(ctx, say("do_not_call", tl, { name: first(c.name) }));
      if (!withinCallHours()) return reply(ctx, say("call_hours", tl, { start: getSetting("call_start_hour", "9"), end: getSetting("call_end_hour", "21") }));
      return ask(ctx, { type: "call", customerId: c.id }, { ...intent, customer: c.name }, say("call_confirm", tl, { name: first(c.name), amount: inr(d.total_paise) }), [customerCard(c.id)]);
    }

    case "supplier_quotes": {
      const want: WantLine[] = intent.items.map((w) => {
        const it = findItem(w.name);
        return { name: it?.name ?? titleCase(w.name), qty: w.qty || 1, unit: w.unit ?? it?.unit ?? "piece", item_id: it?.id ?? null };
      });
      if (!want.length) return reply(ctx, say("unclear", tl));
      const list = want.map((w) => `${fmtQty(w.qty)} ${w.unit} ${w.name}`).join(", ");
      return ask(ctx, { type: "quotes", items: want }, intent, say("quotes_confirm", tl, { count: suppliers().length, items: list }));
    }

    case "supplier_match": {
      const reqId = latestRequestId();
      const req = reqId ? quoteRequest(reqId) : null;
      if (!req?.result) return reply(ctx, say("no_quotes", tl));
      const s = intent.supplier ? supplierByName(intent.supplier) : suppliers().find((x) => x.is_regular);
      if (!s) return reply(ctx, say("unclear", tl));
      return ask(ctx, { type: "match", requestId: req.id, supplierId: s.id }, intent, say("match_confirm", tl, { supplier: s.name }));
    }

    case "order_best": {
      const reqId = latestRequestId();
      const req = reqId ? quoteRequest(reqId) : null;
      if (!req?.result) return reply(ctx, say("no_quotes", tl));
      return askOrder(ctx, req.id, intent);
    }

    case "add_customer": {
      if (!intent.customer) return reply(ctx, say("need_customer", tl));
      const name = titleCase(intent.customer);
      return ask(ctx, { type: "add_customer", name, phone: intent.phone, then: null }, intent, say("add_customer_confirm", tl, { name }));
    }

    case "set_price": {
      const it = intent.items[0] ? findItem(intent.items[0].name) : null;
      if (!it || !intent.amount) return reply(ctx, say("unclear", tl));
      const amount = Math.round(intent.amount * 100);
      return ask(ctx, { type: "price", itemId: it.id, amount }, intent, say("price_confirm", tl, { item: it.name, amount: inr(amount) }));
    }

    case "approve":
    case "reject": {
      const a = one<{ id: number }>("select id from approvals where status = 'pending' order by created_at limit 1");
      if (!a) return reply(ctx, say("no_approvals", tl));
      const res = decideApproval(a.id, intent.kind === "approve", user);
      return reply(ctx, intent.kind === "approve" ? say("approved", tl, { what: res }) : say("rejected", tl));
    }

    default:
      return reply(ctx, say("unclear", tl));
  }
}

function honor(name: string, tl: "hi" | "en"): string {
  const f = first(name);
  if (/^(hotel|shree|shri|sri|dr|the)\b/i.test(name) || name.split(" ").length > 2) return name;
  return tl === "en" ? f : `${name.split(" ").slice(-1)[0]} ji`;
}

function fmtQty(q: number): string {
  return Number.isInteger(q) ? String(q) : String(Math.round(q * 100) / 100);
}

async function askOrder(ctx: Ctx, requestId: number, intent: Intent): Promise<Turn> {
  const req = quoteRequest(requestId)!;
  const plan = req.result!.plan.map((p) => `${p.name}: ${p.lines.map((l) => l.name).join(", ")}`).join("; ");
  return ask(ctx, { type: "order", requestId }, intent, say("order_confirm", ctx.tl, { plan, total: inr(req.result!.best_total_paise) }), [{ type: "quotes", request_id: requestId }]);
}

/** Called by the client when a supplier quote round finishes: speak the comparison and offer to order. */
export async function quotesSummary(user: User, requestId: number, langHint: Lang): Promise<Turn> {
  const ctx: Ctx = { user, lang: langHint, tl: langHint === "en" ? "en" : "hi", engine: aiConfigured() ? "claude" : "basic" };
  const req = quoteRequest(requestId);
  if (!req?.result) return reply(ctx, say("no_quotes", ctx.tl));
  const r = req.result;
  const parts: Said[] = r.rows
    .filter((row) => row.best_supplier_id != null)
    .map((row) => {
      const short = (id: number) => r.suppliers.find((s) => s.id === id)!.name.split(" ")[0];
      const best = row.prices.find((p) => p.supplier_id === row.best_supplier_id)!.price_paise;
      const tied = row.prices.find((p) => p.supplier_id !== row.best_supplier_id && p.price_paise === best);
      return tied
        ? say("item_tie", ctx.tl, { item: row.name, supplier: short(row.best_supplier_id!), other: short(tied.supplier_id) })
        : say("item_cheapest", ctx.tl, { item: row.name, supplier: short(row.best_supplier_id!) });
    });
  const lines = { display: parts.map((p) => p.display).join(", "), speech: parts.map((p) => p.speech).join(", ") };
  const regular = r.suppliers.find((s) => s.is_regular);
  const savings = r.savings_paise > 0 && regular
    ? say("quotes_savings", ctx.tl, { regular: regular.name.split(" ")[0], amount: inr(r.savings_paise) })
    : regular ? say("quotes_nosavings", ctx.tl, { regular: regular.name.split(" ")[0] }) : { display: "", speech: "" };
  const said = say("quotes_result", ctx.tl, { lines, savings });
  return ask(ctx, { type: "order", requestId }, blankIntent("order_best"), said, [{ type: "quotes", request_id: requestId }]);
}

function examplePhrases(role: "owner" | "staff"): string[] {
  const staff = ["Ramesh ko 200 udhaar likho", "2 kilo cheeni, ek Fortune tel, Verma ji ke liye", "Sunita ne 500 diye", "Ramesh ka kitna baaki hai"];
  if (role === "staff") return staff;
  return ["Aaj kitna aaya?", "Jinka 15 din se zyada baaki hai, sabko yaad dila do", "20 kilo chawal, 10 litre tel chahiye", ...staff];
}

// ---------------------------------------------------------------------------
// Running a confirmed action
// ---------------------------------------------------------------------------

function logUndo(userId: number, kind: string, undo: object): { action_id: number; until: number } {
  const { id } = run("insert into actions (user_id, kind, undo, created_at) values (?, ?, ?, ?)", userId, kind, JSON.stringify(undo), now());
  return { action_id: id, until: Date.now() + 10_000 };
}

async function execute(action: Action, ctx: Ctx, intent: Intent): Promise<Turn> {
  const { user, tl } = ctx;
  switch (action.type) {
    case "bill": {
      const b = createBill({ customerId: action.customerId, items: action.items, userId: user.id });
      const undo = logUndo(user.id, "bill", { type: "bill", id: b.id });
      let open: string | undefined;
      let said = say("bill_made", tl);
      if (action.customerId && action.sendVia === "email") {
        const r = await sendBill(b.id, "email");
        said = r.emailed ? say("bill_emailed", tl) : say("bill_made", tl);
      } else if (action.customerId) {
        open = (await sendBill(b.id, "whatsapp")).whatsapp_url;
        said = say("bill_sent", tl);
      }
      return reply(ctx, said, [{ type: "bill", bill: billView(b.id)! }], { open_url: open, undo });
    }
    case "udhaar": {
      if (action.viaApproval) {
        const { id } = run("insert into approvals (kind, payload, requested_by, created_at) values ('udhaar', ?, ?, ?)",
          JSON.stringify({ customerId: action.customerId, amount: action.amount, reason: action.reason ?? null }), user.id, now());
        emit({ type: "approval", id, status: "pending" });
        return reply(ctx, say("approval_sent", tl), [{ type: "approval", id, text: approvalText(id), status: "pending" }]);
      }
      const lid = addLedger(action.customerId, "udhaar", action.amount, intent.customer ? null : null, user.id);
      const undo = logUndo(user.id, "ledger", { type: "ledger", id: lid });
      const d = customerDue(action.customerId)!;
      return reply(ctx, say("udhaar_done", tl, { name: first(d.name), total: inr(d.total_paise) }), [customerCard(action.customerId)], { undo });
    }
    case "payment": {
      const r = recordPayment(action.customerId, action.amount, action.method, user.id);
      const undo = logUndo(user.id, "payment", { type: "payment", ledgerId: r.ledgerId, paymentId: r.paymentId });
      const d = customerDue(action.customerId)!;
      return reply(ctx, say("payment_done", tl, { name: first(d.name), due: inr(d.total_paise) }), [customerCard(action.customerId)], { undo });
    }
    case "limit": {
      const prev = getCustomer(action.customerId)?.credit_limit_paise ?? null;
      updateCustomer(action.customerId, { credit_limit_paise: action.amount });
      const undo = logUndo(user.id, "limit", { type: "limit", customerId: action.customerId, prev });
      return reply(ctx, say("limit_done", tl, { name: first(getCustomer(action.customerId)!.name), amount: inr(action.amount) }), [customerCard(action.customerId)], { undo });
    }
    case "recurring": {
      run("update recurring set active = 0 where customer_id = ?", action.customerId);
      const { id } = run("insert into recurring (customer_id, amount_paise, frequency, day, grace_days, call_remind, created_at) values (?, ?, ?, ?, 3, 1, ?)",
        action.customerId, action.amount, action.frequency, action.day, now());
      const undo = logUndo(user.id, "recurring", { type: "recurring", id });
      emit({ type: "data" });
      const c = getCustomer(action.customerId)!;
      return reply(ctx, say("recurring_done", tl), [{
        type: "summary", title: `${c.name} · recurring`,
        lines: [`${inr(action.amount)} ${action.frequency === "monthly" ? `every month on the ${ordinal(action.day)}` : `every ${weekday(action.day % 7, "en").display}`}`, "Bill goes out 3 days before", "3 days grace, then one reminder"],
      }], { undo });
    }
    case "remind": {
      const ids: number[] = [];
      for (const cid of action.customerIds) ids.push(await callCustomer(cid));
      return reply(ctx, say("calls_started", tl), [{ type: "calls", title: "Reminder calls", ids }]);
    }
    case "call": {
      const id = await callCustomer(action.customerId);
      return reply(ctx, say("calls_started", tl), [{ type: "calls", title: "Reminder call", ids: [id] }]);
    }
    case "quotes": {
      const { requestId, callIds } = await startQuoteRequest(action.items, user.id);
      return reply(ctx, say("quotes_started", tl), [{ type: "calls", title: "Supplier calls", ids: callIds }], { watch_quotes: requestId });
    }
    case "match": {
      const s = suppliers().find((x) => x.id === action.supplierId)!;
      const id = askToMatch(action.requestId, action.supplierId);
      return reply(ctx, say("match_started", tl, { supplier: s.name }), [{ type: "calls", title: "Rate match call", ids: [id] }], { watch_quotes: action.requestId });
    }
    case "order": {
      const r = placeOrders(action.requestId, "best", user.id);
      return reply(ctx, say("order_done", tl), [{ type: "orders", orders: r.orders }], { open_url: r.orders[0]?.whatsapp_url });
    }
    case "add_customer": {
      const c = addCustomer(action.name, action.phone);
      const undo = logUndo(user.id, "customer", { type: "customer", id: c.id });
      if (action.then) {
        const next = await build({ ...action.then, customer: c.name }, ctx, c.id);
        return { ...next, display: `${say("add_customer_done", tl, { name: c.name }).display} ${next.display}`, speech: `${say("add_customer_done", tl, { name: c.name }).speech} ${next.speech}` };
      }
      return reply(ctx, say("add_customer_done", tl, { name: c.name }), [customerCard(c.id)], { undo });
    }
    case "price": {
      const prev = one<{ price_paise: number; name: string }>("select price_paise, name from items where id = ?", action.itemId)!;
      run("update items set price_paise = ? where id = ?", action.amount, action.itemId);
      const undo = logUndo(user.id, "price", { type: "price", id: action.itemId, prev: prev.price_paise });
      return reply(ctx, say("price_done", tl, { item: prev.name, amount: inr(action.amount) }), [], { undo });
    }
  }
}

// ---------------------------------------------------------------------------
// Undo (10 seconds) and approvals
// ---------------------------------------------------------------------------

export function undoAction(userId: number, actionId?: number): boolean {
  const a = actionId
    ? one<{ id: number; undo: string; created_at: number }>("select id, undo, created_at from actions where id = ? and user_id = ? and undone = 0", actionId, userId)
    : one<{ id: number; undo: string; created_at: number }>("select id, undo, created_at from actions where user_id = ? and undone = 0 order by id desc limit 1", userId);
  if (!a || now() - a.created_at > 12_000) return false;
  const u = JSON.parse(a.undo) as { type: string; id?: number; ledgerId?: number | null; paymentId?: number; customerId?: number; prev?: number | null };
  switch (u.type) {
    case "ledger": run("update ledger set undone = 1 where id = ?", u.id!); break;
    case "payment":
      if (u.ledgerId) run("update ledger set undone = 1 where id = ?", u.ledgerId);
      run("delete from payments where id = ?", u.paymentId!);
      break;
    case "bill": {
      const b = one<{ status: string }>("select status from bills where id = ?", u.id!);
      if (b?.status === "paid") return false;
      run("update bills set undone = 1 where id = ?", u.id!);
      break;
    }
    case "limit": run("update customers set credit_limit_paise = ? where id = ?", u.prev ?? null, u.customerId!); break;
    case "recurring": run("update recurring set active = 0 where id = ?", u.id!); break;
    case "customer": run("update customers set merged_into = -1 where id = ?", u.id!); break;
    case "price": run("update items set price_paise = ? where id = ?", u.prev!, u.id!); break;
  }
  run("update actions set undone = 1 where id = ?", a.id);
  emit({ type: "data" });
  return true;
}

function undoLast(ctx: Ctx): Turn {
  const ok = undoAction(ctx.user.id);
  return turnOf(ctx, say(ok ? "undone" : "undo_none", ctx.tl));
}

function ordinal(n: number): string {
  const v = n % 100;
  return n + (v >= 11 && v <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th");
}

export function approvalText(id: number): string {
  const a = one<{ kind: string; payload: string; requested_by: number }>("select kind, payload, requested_by from approvals where id = ?", id);
  if (!a) return "";
  const p = JSON.parse(a.payload) as { customerId: number; amount: number; reason?: string };
  const by = one<{ name: string }>("select name from users where id = ?", a.requested_by)?.name ?? "Staff";
  const c = getCustomer(p.customerId);
  return `${by}: ${inr(p.amount)} credit for ${c?.name ?? "customer"}${p.reason ? ` (${p.reason})` : ""}`;
}

export function pendingApprovals() {
  return all<{ id: number; created_at: number }>("select id, created_at from approvals where status = 'pending' order by created_at").map((a) => ({ ...a, text: approvalText(a.id) }));
}

export function decideApproval(id: number, approve: boolean, owner: User): string {
  const a = one<{ kind: string; payload: string; requested_by: number; status: string }>("select * from approvals where id = ?", id);
  if (!a || a.status !== "pending") return "";
  const p = JSON.parse(a.payload) as { customerId: number; amount: number };
  if (approve && a.kind === "udhaar") addLedger(p.customerId, "udhaar", p.amount, "Owner approved", a.requested_by);
  run("update approvals set status = ?, decided_at = ? where id = ?", approve ? "approved" : "rejected", now(), id);
  emit({ type: "approval", id, status: approve ? "approved" : "rejected" });
  void owner;
  const c = getCustomer(p.customerId);
  return approve ? `${inr(p.amount)} credit written for ${c?.name ?? ""}.` : "";
}

