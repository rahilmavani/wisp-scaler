import "server-only";
import crypto from "node:crypto";
import { all, getSetting, one, run, tx } from "./db";
import { now } from "./clock";
import { emit } from "./events";
import { realCallsConfigured, webhookSecret, type Line } from "./calls";
import { baseUrl, whatsappLink } from "./bills";
import { inr } from "./money";

/**
 * Best rate from suppliers: the owner says what they need, the app calls every supplier at the same
 * time, collects price, delivery time and credit days, and shows where each item is cheapest.
 */

export interface Supplier { id: number; name: string; phone: string | null; is_regular: number; price_factor: number; delivery: string; credit_days: number; item_bias: string }
export interface WantLine { name: string; qty: number; unit: string; item_id: number | null }
export interface QuoteLine { name: string; qty: number; unit: string; price_paise: number | null }
export interface Comparison {
  rows: { name: string; qty: number; unit: string; prices: { supplier_id: number; price_paise: number | null }[]; best_supplier_id: number | null }[];
  suppliers: { id: number; name: string; is_regular: number; delivery: string | null; credit_days: number | null; total_paise: number; complete: boolean }[];
  regular_total_paise: number | null; best_total_paise: number; savings_paise: number;
  plan: { supplier_id: number; name: string; lines: QuoteLine[]; total_paise: number }[];
}

export function suppliers(): Supplier[] {
  return all<Supplier>("select * from suppliers order by is_regular desc, name");
}

export function supplierByName(name: string): Supplier | undefined {
  const n = name.toLowerCase();
  return suppliers().find((s) => s.name.toLowerCase().includes(n) || n.includes(s.name.toLowerCase().split(" ")[0]));
}

function itemCost(name: string): { cost: number; unit: string } | null {
  const it = one<{ cost_paise: number; unit: string }>("select cost_paise, unit from items where lower(name) = lower(?)", name);
  return it ? { cost: it.cost_paise, unit: it.unit } : null;
}

function demoPrice(s: Supplier, name: string, requestId: number): number | null {
  const it = itemCost(name);
  if (!it) return null;
  const bias = (JSON.parse(s.item_bias) as Record<string, number>)[name] ?? 1;
  const h = crypto.createHash("md5").update(`${requestId}:${s.id}:${name}`).digest()[0] / 255;
  const p = (it.cost * s.price_factor * bias * (0.99 + h * 0.03)) / 100;
  return Math.round(p * 2) * 50; // nearest 50 paise
}

export async function startQuoteRequest(want: WantLine[], userId: number): Promise<{ requestId: number; callIds: number[] }> {
  const { id: requestId } = run(
    "insert into quote_requests (items, status, created_at, created_by) values (?, 'calling', ?, ?)",
    JSON.stringify(want), now(), userId,
  );
  const real = realCallsConfigured("supplier");
  const callIds: number[] = [];
  const list = suppliers();
  for (const s of list) {
    const token = "st_" + crypto.randomBytes(12).toString("base64url");
    const { id } = run(
      `insert into calls (kind, supplier_id, quote_request_id, status, mode, call_token, created_at) values ('supplier', ?, ?, 'ringing', ?, ?, ?)`,
      s.id, requestId, real ? "real" : "demo", token, now(),
    );
    callIds.push(id);
    emit({ type: "call", id, status: "ringing" });
  }
  emit({ type: "quotes", requestId, status: "calling" });
  list.forEach((s, i) => {
    if (real) void placeRealSupplierCall(callIds[i], s, want);
    else runDemoSupplierCall(callIds[i], s, want, requestId, 700 * i);
  });
  return { requestId, callIds };
}

function wantText(want: WantLine[]): string {
  return want.map((w) => `${fmtQty(w.qty)} ${w.unit} ${w.name}`).join(", ");
}

function fmtQty(q: number): string {
  return Number.isInteger(q) ? String(q) : q.toFixed(1);
}

async function placeRealSupplierCall(callId: number, s: Supplier, want: WantLine[]): Promise<void> {
  const e = process.env;
  const map = new Map((e.DEMO_CALL_PHONES || "").split(",").map((p) => p.split("=").map((x) => x.trim())).filter((p) => p.length === 2) as [string, string][]);
  const raw = map.get(s.name) ?? e.DEMO_SUPPLIER_PHONE ?? e.DEMO_CUSTOMER_PHONE ?? s.phone ?? "";
  const digits = raw.replace(/\D/g, "");
  const to = digits.length === 10 ? `+91${digits}` : `+${digits}`;
  try {
    const url = `https://apps.sarvam.ai/api/outbounds/v1/orgs/${e.SARVAM_ORG_ID}/workspaces/${e.SARVAM_WORKSPACE_ID}/outbounds`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-Key": e.SARVAM_AGENTS_API_KEY! },
      body: JSON.stringify({
        app_config: {
          app_id: e.SARVAM_SUPPLIER_APP_ID,
          app_version: e.SARVAM_SUPPLIER_APP_VERSION ? Number(e.SARVAM_SUPPLIER_APP_VERSION) : undefined,
          connection_config: { connection_id: e.SARVAM_CONNECTION_ID, agent_phone_number: e.SARVAM_AGENT_PHONE },
          agent_variables: { supplier_name: s.name, merchant_name: getSetting("shop_name"), items_list: wantText(want) },
        },
        user_config: { user_phone_number: to },
        webhook_config: { url: `${baseUrl()}/api/webhooks/sarvam?token=${encodeURIComponent(webhookSecret())}`, metadata: { call_id: String(callId), kind: "supplier" } },
      }),
    });
    if (!res.ok) throw new Error(`Sarvam ${res.status}: ${(await res.text()).slice(0, 160)}`);
    const body = (await res.json()) as { attempt_id?: string };
    run("update calls set attempt_id = ? where id = ?", body.attempt_id ?? null, callId);
  } catch (err) {
    await recordSupplierQuote(callId, "failed", { summary: (err as Error).message }, []);
  }
}

/** The delivery promise as the supplier says it on the call (Hinglish). */
function spokenDelivery(d: string): string {
  return ({ "tomorrow morning": "Kal subah", "today evening": "Aaj shaam", "in 2 days": "2 din mein" } as Record<string, string>)[d.toLowerCase()] ?? d;
}

const rupees = (p: number) => `₹${(p / 100).toString().replace(/\.0$/, "")}`;
const perUnit = (u: string) => (u === "kg" ? "kg" : u);

function runDemoSupplierCall(callId: number, s: Supplier, want: WantLine[], requestId: number, startDelay: number): void {
  const shop = getSetting("shop_name");
  const lines: QuoteLine[] = want.map((w) => ({ name: w.name, qty: w.qty, unit: w.unit, price_paise: demoPrice(s, w.name, requestId) }));
  const priceText = lines
    .map((l) => (l.price_paise == null ? `${l.name} abhi nahi hai` : `${l.name} ₹${(l.price_paise / 100).toString().replace(/\.0$/, "")} ${l.unit === "kg" ? "kilo" : l.unit}`))
    .join(", ");
  const credit = s.credit_days ? `${s.credit_days} din ka udhaar chalega` : "cash pe hi denge";
  const script: Line[] = [
    { role: "agent", text: `Namaste ${s.name.split(" ")[0]} ji, ${shop} se bol rahe hain. Humein ${wantText(want)} chahiye. Aapka rate kya chal raha hai?` },
    { role: "supplier", text: `${priceText}.` },
    { role: "agent", text: "Delivery kab tak ho jayegi, aur payment ke liye kitne din milenge?" },
    { role: "supplier", text: `${spokenDelivery(s.delivery)} aa jayega. ${credit[0].toUpperCase()}${credit.slice(1)}.` },
    { role: "agent", text: "Theek hai, dhanyavaad. Order confirm karke batate hain." },
  ];
  let delay = 1500 + startDelay;
  for (const line of script) {
    setTimeout(() => appendCallLine(callId, line), delay);
    delay += 1300 + line.text.length * 22;
  }
  setTimeout(() => {
    const priceEn = lines.map((l) => (l.price_paise == null ? `${l.name} not available` : `${l.name} ${rupees(l.price_paise)}/${perUnit(l.unit)}`)).join(", ");
    const creditEn = s.credit_days ? `${s.credit_days} days credit` : "cash only";
    saveQuote(callId, lines, s.delivery, s.credit_days, "done", `${priceEn}. Delivery ${s.delivery.toLowerCase()}, ${creditEn}.`);
  }, delay + 500);
}

function appendCallLine(callId: number, line: Line): void {
  const r = one<{ transcript: string }>("select transcript from calls where id = ?", callId);
  if (!r) return;
  const t = JSON.parse(r.transcript) as Line[];
  t.push(line);
  run("update calls set transcript = ?, status = 'talking' where id = ?", JSON.stringify(t), callId);
  emit({ type: "call", id: callId, status: "talking" });
}

function saveQuote(callId: number, lines: QuoteLine[], delivery: string | null, creditDays: number | null, status: string, summary: string): void {
  const call = one<{ supplier_id: number; quote_request_id: number }>("select supplier_id, quote_request_id from calls where id = ?", callId);
  if (!call) return;
  const total = lines.reduce((s, l) => s + (l.price_paise ?? 0) * l.qty, 0);
  tx(() => {
    run("update calls set status = ?, summary = ?, ended_at = ?, outcome = ? where id = ?", status, summary, now(), status === "done" ? "quoted" : "no_quote", callId);
    if (status === "done") {
      run(
        "insert into quotes (request_id, supplier_id, lines, delivery, credit_days, total_paise, status, created_at) values (?, ?, ?, ?, ?, ?, 'received', ?)",
        call.quote_request_id, call.supplier_id, JSON.stringify(lines), delivery, creditDays, Math.round(total), now(),
      );
    }
  });
  emit({ type: "call", id: callId, status });
  maybeFinishRequest(call.quote_request_id);
}

/** Real supplier calls: the agent returns its notes in `quote_text` (e.g. "chawal 40, tel 148"),
 * plus `delivery` and `credit_days`. Prices are read from that text. */
export async function recordSupplierQuote(callId: number, status: string, vars: Record<string, string>, transcript: Line[]): Promise<void> {
  const req = one<{ items: string }>("select q.items from calls c join quote_requests q on q.id = c.quote_request_id where c.id = ?", callId);
  const want = req ? (JSON.parse(req.items) as WantLine[]) : [];
  const text = `${vars.quote_text ?? ""} ${transcript.filter((l) => l.role !== "agent").map((l) => l.text).join(" ")}`.toLowerCase();
  const lines: QuoteLine[] = want.map((w) => {
    const names = [w.name.toLowerCase(), ...(one<{ aliases: string }>("select aliases from items where lower(name) = lower(?)", w.name)?.aliases.split(",") ?? [])];
    for (const n of names) {
      const m = text.match(new RegExp(`${n.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[^0-9₹]{0,20}₹?\\s?(\\d+(?:\\.\\d+)?)`));
      if (m) return { name: w.name, qty: w.qty, unit: w.unit, price_paise: Math.round(Number(m[1]) * 100) };
    }
    return { name: w.name, qty: w.qty, unit: w.unit, price_paise: null };
  });
  const credit = Number((vars.credit_days ?? "").replace(/\D/g, "")) || 0;
  saveQuote(callId, lines, vars.delivery || null, credit, status === "done" ? "done" : status, vars.summary || "Supplier call");
}

function maybeFinishRequest(requestId: number): void {
  const pending = one<{ n: number }>(
    "select count(*) as n from calls where quote_request_id = ? and status in ('ringing','talking')", requestId,
  )!.n;
  if (pending > 0) return;
  const result = compare(requestId);
  run("update quote_requests set status = 'done', result = ? where id = ?", JSON.stringify(result), requestId);
  emit({ type: "quotes", requestId, status: "done" });
}

/** How soon a delivery promise is: today < tomorrow < in N days < unknown. Used to break price ties. */
export function deliveryRank(d: string | null | undefined): number {
  const t = (d ?? "").toLowerCase();
  if (!t) return 99;
  if (/today|aaj|same day|tonight|shaam/.test(t)) return 0;
  if (/tomorrow|kal/.test(t)) return 1;
  const n = t.match(/(\d+)\s*(day|din)/);
  if (n) return Number(n[1]);
  if (/parso/.test(t)) return 2;
  return 50;
}

export function compare(requestId: number): Comparison {
  const req = one<{ items: string }>("select items from quote_requests where id = ?", requestId);
  const want = req ? (JSON.parse(req.items) as WantLine[]) : [];
  const quotes = all<{ supplier_id: number; lines: string; delivery: string | null; credit_days: number | null }>(
    "select supplier_id, lines, delivery, credit_days from quotes where request_id = ? and status = 'received' order by id", requestId,
  );
  const sup = new Map(suppliers().map((s) => [s.id, s]));
  // Latest quote per supplier wins (a "match" call replaces the first one).
  const latest = new Map<number, { lines: QuoteLine[]; delivery: string | null; credit_days: number | null }>();
  for (const q of quotes) latest.set(q.supplier_id, { lines: JSON.parse(q.lines), delivery: q.delivery, credit_days: q.credit_days });

  const rows = want.map((w) => {
    const prices = [...latest.entries()].map(([sid, q]) => ({ supplier_id: sid, price_paise: q.lines.find((l) => l.name === w.name)?.price_paise ?? null }));
    const valid = prices.filter((p) => p.price_paise != null) as { supplier_id: number; price_paise: number }[];
    // Same price: sooner delivery wins, then more credit days, then the regular supplier.
    const q = (id: number) => latest.get(id)!;
    valid.sort((a, b) =>
      a.price_paise - b.price_paise ||
      deliveryRank(q(a.supplier_id).delivery) - deliveryRank(q(b.supplier_id).delivery) ||
      (q(b.supplier_id).credit_days ?? 0) - (q(a.supplier_id).credit_days ?? 0) ||
      (sup.get(b.supplier_id)?.is_regular ?? 0) - (sup.get(a.supplier_id)?.is_regular ?? 0));
    return { name: w.name, qty: w.qty, unit: w.unit, prices, best_supplier_id: valid[0]?.supplier_id ?? null };
  });
  const supplierRows = [...latest.entries()].map(([sid, q]) => {
    const s = sup.get(sid)!;
    const complete = want.every((w) => q.lines.find((l) => l.name === w.name)?.price_paise != null);
    const total = q.lines.reduce((t, l) => t + (l.price_paise ?? 0) * l.qty, 0);
    return { id: sid, name: s.name, is_regular: s.is_regular, delivery: q.delivery, credit_days: q.credit_days, total_paise: Math.round(total), complete };
  });
  const regular = supplierRows.find((s) => s.is_regular);
  const planMap = new Map<number, QuoteLine[]>();
  let best = 0;
  for (const r of rows) {
    if (r.best_supplier_id == null) continue;
    const price = r.prices.find((p) => p.supplier_id === r.best_supplier_id)!.price_paise!;
    best += price * r.qty;
    const arr = planMap.get(r.best_supplier_id) ?? [];
    arr.push({ name: r.name, qty: r.qty, unit: r.unit, price_paise: price });
    planMap.set(r.best_supplier_id, arr);
  }
  const regularTotal = regular?.complete ? regular.total_paise : null;
  return {
    rows, suppliers: supplierRows, regular_total_paise: regularTotal, best_total_paise: Math.round(best),
    savings_paise: regularTotal != null ? Math.max(0, Math.round(regularTotal - best)) : 0,
    plan: [...planMap.entries()].map(([sid, lines]) => ({
      supplier_id: sid, name: sup.get(sid)!.name, lines, total_paise: Math.round(lines.reduce((t, l) => t + (l.price_paise ?? 0) * l.qty, 0)),
    })),
  };
}

export function quoteRequest(id: number) {
  const r = one<{ id: number; items: string; status: string; created_at: number; result: string | null }>("select * from quote_requests where id = ?", id);
  if (!r) return null;
  const callIds = all<{ id: number }>("select id from calls where quote_request_id = ? order by id", id).map((c) => c.id);
  return { id: r.id, items: JSON.parse(r.items) as WantLine[], status: r.status, created_at: r.created_at, result: r.result ? (JSON.parse(r.result) as Comparison) : null, callIds };
}

export function latestRequestId(): number | null {
  return one<{ id: number }>("select id from quote_requests order by id desc limit 1")?.id ?? null;
}

/** Ask one supplier to match the best price on the items where someone else was cheaper. */
export function askToMatch(requestId: number, supplierId: number): number {
  const req = quoteRequest(requestId);
  if (!req?.result) throw new Error("Wait for the rates first");
  const s = suppliers().find((x) => x.id === supplierId)!;
  const targets = req.result.rows.filter((r) => r.best_supplier_id !== supplierId && r.best_supplier_id != null);
  const mine = all<{ lines: string }>("select lines from quotes where request_id = ? and supplier_id = ? order by id desc limit 1", requestId, supplierId)[0];
  const lines: QuoteLine[] = mine ? JSON.parse(mine.lines) : [];
  const { id } = run(
    "insert into calls (kind, supplier_id, quote_request_id, status, mode, created_at) values ('supplier', ?, ?, 'ringing', 'demo', ?)",
    supplierId, requestId, now(),
  );
  run("update quote_requests set status = 'calling' where id = ?", requestId);
  emit({ type: "call", id, status: "ringing" });
  emit({ type: "quotes", requestId, status: "calling" });
  const asks = targets.map((t) => {
    const bestPrice = t.prices.find((p) => p.supplier_id === t.best_supplier_id)!.price_paise!;
    return { name: t.name, unit: t.unit, best: bestPrice };
  });
  const askText = asks.map((a) => `${a.name} ₹${a.best / 100} ${a.unit === "kg" ? "kilo" : a.unit}`).join(", ");
  // The regular supplier matches most items to keep the relationship; it won't go below cost.
  const agreed = asks.map((a, i) => {
    const cost = itemCost(a.name)?.cost ?? 0;
    const ok = a.best >= cost * 0.97 && i < 2;
    return { ...a, ok };
  });
  const yes = agreed.filter((a) => a.ok);
  const no = agreed.filter((a) => !a.ok);
  const reply = yes.length
    ? `Aap purane customer ho. ${yes.map((a) => a.name).join(" aur ")} ${yes.map((a) => `₹${a.best / 100}`).join(", ")} pe de dunga${no.length ? `, ${no.map((a) => a.name).join(", ")} ka rate kam nahi hoga` : ""}.`
    : "Is rate pe nahi ho payega, maafi.";
  const script: Line[] = [
    { role: "agent", text: `Namaste ${s.name.split(" ")[0]} ji, ${getSetting("shop_name")} se. Doosri jagah ${askText} mil raha hai. Aap match kar sakte hain?` },
    { role: "supplier", text: reply },
    { role: "agent", text: "Bahut dhanyavaad. Order confirm karke batate hain." },
  ];
  let delay = 1500;
  for (const line of script) {
    setTimeout(() => appendCallLine(id, line), delay);
    delay += 1400 + line.text.length * 22;
  }
  setTimeout(() => {
    const updated = lines.map((l) => {
      const a = yes.find((y) => y.name === l.name);
      return a ? { ...l, price_paise: a.best } : l;
    });
    // Items this supplier hadn't quoted stay as they were.
    const summary = yes.length
      ? `Matched ${yes.map((a) => `${a.name} at ${rupees(a.best)}/${perUnit(a.unit)}`).join(", ")}${no.length ? `; won't lower ${no.map((a) => a.name).join(", ")}` : ""}.`
      : "Couldn't match the best rate.";
    saveQuote(id, updated, s.delivery, s.credit_days, "done", summary);
  }, delay + 500);
  return id;
}

export function placeOrders(requestId: number, mode: "best" | number, userId: number): { orders: { supplier: string; total_paise: number; whatsapp_url: string }[] } {
  const req = quoteRequest(requestId);
  if (!req?.result) throw new Error("Rates haven't come in yet");
  const plan =
    mode === "best"
      ? req.result.plan
      : (() => {
          const s = req.result.suppliers.find((x) => x.id === mode);
          if (!s) throw new Error("No quote from this supplier");
          const lines = req.result.rows.map((r) => ({ name: r.name, qty: r.qty, unit: r.unit, price_paise: r.prices.find((p) => p.supplier_id === mode)?.price_paise ?? null }));
          return [{ supplier_id: mode, name: s.name, lines, total_paise: s.total_paise }];
        })();
  const out = tx(() =>
    plan.map((p) => {
      run("insert into supplier_orders (supplier_id, request_id, lines, total_paise, paid, created_at) values (?, ?, ?, ?, 0, ?)",
        p.supplier_id, requestId, JSON.stringify(p.lines), p.total_paise, now());
      const s = suppliers().find((x) => x.id === p.supplier_id)!;
      const text = `Namaste ${s.name.split(" ")[0]} ji, ${getSetting("shop_name")} ka order:\n${p.lines.map((l) => `• ${l.name} ${fmtQty(l.qty)} ${l.unit} @ ₹${(l.price_paise ?? 0) / 100}`).join("\n")}\nTotal: ${inr(p.total_paise)}\nDhanyavaad!`;
      return { supplier: s.name, total_paise: p.total_paise, whatsapp_url: whatsappLink(s.phone, text) };
    }),
  );
  run("update quote_requests set status = 'ordered' where id = ?", requestId);
  void userId;
  emit({ type: "quotes", requestId, status: "ordered" });
  emit({ type: "data" });
  return { orders: out };
}

export function supplierOverview() {
  return suppliers().map((s) => {
    const owed = one<{ t: number | null }>("select sum(total_paise) as t from supplier_orders where supplier_id = ? and paid = 0", s.id)!.t ?? 0;
    const orders = all<{ id: number; lines: string; total_paise: number; paid: number; created_at: number }>(
      "select id, lines, total_paise, paid, created_at from supplier_orders where supplier_id = ? order by created_at desc limit 10", s.id,
    ).map((o) => ({ ...o, lines: JSON.parse(o.lines) as QuoteLine[] }));
    return { ...s, owed_paise: owed, orders };
  });
}

export function markOrderPaid(orderId: number): void {
  run("update supplier_orders set paid = 1 where id = ?", orderId);
  emit({ type: "data" });
}

export function recentRequests(limit = 8) {
  return all<{ id: number }>("select id from quote_requests order by id desc limit ?", limit).map((r) => quoteRequest(r.id)!);
}
