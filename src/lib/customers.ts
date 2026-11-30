import "server-only";
import { all, one, run, tx } from "./db";
import { now, today } from "./clock";
import { emit } from "./events";
import { DAY, istDay, istHour, istDayStart } from "./time";

export interface Customer {
  id: number; name: string; phone: string | null; email: string | null; notes: string | null;
  credit_limit_paise: number | null; do_not_call: number; created_at: number;
}

export interface Due {
  customer_id: number; name: string; phone: string | null;
  udhaar_paise: number; bills_paise: number; total_paise: number;
  /** Days since the oldest unpaid udhaar entry or unpaid bill. */
  oldest_days: number; credit_limit_paise: number | null; do_not_call: number;
}

export function getCustomer(id: number): Customer | undefined {
  return one<Customer>("select * from customers where id = ? and merged_into is null", id);
}

export function activeCustomers(): Customer[] {
  return all<Customer>("select * from customers where merged_into is null order by name");
}

/** Outstanding udhaar after applying payments oldest-first, and the date of the oldest unpaid entry. */
export function udhaarBalance(customerId: number): { balance: number; oldestAt: number | null } {
  const rows = all<{ kind: string; amount_paise: number; created_at: number }>(
    "select kind, amount_paise, created_at from ledger where customer_id = ? and undone = 0 order by created_at, id",
    customerId,
  );
  const open: { amount: number; at: number }[] = [];
  let credit = 0;
  for (const r of rows) {
    if (r.kind === "udhaar") open.push({ amount: r.amount_paise, at: r.created_at });
    else credit += r.amount_paise;
  }
  for (const o of open) {
    const used = Math.min(o.amount, credit);
    o.amount -= used;
    credit -= used;
  }
  const left = open.filter((o) => o.amount > 0);
  return { balance: left.reduce((s, o) => s + o.amount, 0) - credit, oldestAt: left[0]?.at ?? null };
}

export function customerDue(customerId: number): Due | null {
  const c = getCustomer(customerId);
  if (!c) return null;
  const { balance, oldestAt } = udhaarBalance(customerId);
  const bills = all<{ total_paise: number; created_at: number }>(
    "select total_paise, created_at from bills where customer_id = ? and status in ('pending','overdue') and undone = 0",
    customerId,
  );
  const billsTotal = bills.reduce((s, b) => s + b.total_paise, 0);
  const oldest = Math.min(oldestAt ?? Infinity, ...bills.map((b) => b.created_at));
  const days = Number.isFinite(oldest) ? today() - istDay(oldest) : 0;
  return {
    customer_id: c.id, name: c.name, phone: c.phone,
    udhaar_paise: Math.max(balance, 0), bills_paise: billsTotal, total_paise: Math.max(balance, 0) + billsTotal,
    oldest_days: days, credit_limit_paise: c.credit_limit_paise, do_not_call: c.do_not_call,
  };
}

/** Everyone who owes money, biggest first. */
export function allDues(minDays = 0): Due[] {
  const ids = all<{ id: number }>(
    `select distinct c.id from customers c where c.merged_into is null and (
        exists (select 1 from ledger l where l.customer_id = c.id and l.undone = 0)
        or exists (select 1 from bills b where b.customer_id = c.id and b.status in ('pending','overdue') and b.undone = 0))`,
  );
  return ids
    .map((r) => customerDue(r.id)!)
    .filter((d) => d && d.total_paise > 0 && d.oldest_days >= minDays)
    .sort((a, b) => b.oldest_days - a.oldest_days || b.total_paise - a.total_paise);
}

export function addCustomer(name: string, phone: string | null, email: string | null = null): Customer {
  const { id } = run(
    "insert into customers (name, phone, email, created_at) values (?, ?, ?, ?)",
    name.trim(), phone ? normalisePhone(phone) : null, email, now(),
  );
  emit({ type: "data" });
  return getCustomer(id)!;
}

export function normalisePhone(p: string): string {
  const d = p.replace(/\D/g, "");
  return d.length > 10 && d.startsWith("91") ? d.slice(-10) : d;
}

export function addLedger(customerId: number, kind: "udhaar" | "payment", amountPaise: number, note: string | null, userId: number): number {
  const { id } = run(
    "insert into ledger (customer_id, kind, amount_paise, note, created_by, created_at) values (?, ?, ?, ?, ?, ?)",
    customerId, kind, amountPaise, note, userId, now(),
  );
  emit({ type: "ledger", customerId });
  return id;
}

/** Money received from a customer: settles udhaar first, and counts in today's collections. */
export function recordPayment(customerId: number, amountPaise: number, method: string, userId: number): { ledgerId: number | null; paymentId: number } {
  return tx(() => {
    const { balance } = udhaarBalance(customerId);
    let ledgerId: number | null = null;
    if (balance > 0) ledgerId = addLedger(customerId, "payment", amountPaise, method === "cash" ? "Cash" : "UPI", userId);
    const { id } = run(
      "insert into payments (customer_id, amount_paise, method, paid_at, label, category, created_by) values (?, ?, ?, ?, ?, ?, ?)",
      customerId, amountPaise, method, now(), balance > 0 ? "Credit repaid" : "Payment", balance > 0 ? "Credit payment" : "Payment", userId,
    );
    emit({ type: "payment", customerId, amount: amountPaise });
    return { ledgerId, paymentId: id };
  });
}

export function updateCustomer(id: number, patch: Partial<Pick<Customer, "name" | "phone" | "email" | "notes" | "credit_limit_paise" | "do_not_call">>): Customer {
  const cur = getCustomer(id);
  if (!cur) throw new Error("Customer not found");
  const next = { ...cur, ...patch };
  run(
    "update customers set name = ?, phone = ?, email = ?, notes = ?, credit_limit_paise = ?, do_not_call = ? where id = ?",
    next.name.trim(), next.phone ? normalisePhone(next.phone) : null, next.email || null, next.notes || null,
    next.credit_limit_paise ?? null, next.do_not_call ? 1 : 0, id,
  );
  emit({ type: "data" });
  return getCustomer(id)!;
}

/** Fold a duplicate customer into another: all their money history moves over. */
export function mergeCustomers(fromId: number, intoId: number): void {
  if (fromId === intoId) throw new Error("Same customer");
  tx(() => {
    for (const t of ["payments", "ledger", "bills", "calls", "recurring", "pay_links"]) {
      run(`update ${t} set customer_id = ? where customer_id = ?`, intoId, fromId);
    }
    run("update customers set merged_into = ? where id = ?", intoId, fromId);
  });
  emit({ type: "data" });
}

export interface Profile {
  customer: Customer;
  due: Due;
  total_paid_paise: number; payments_count: number; last_paid_at: number | null;
  usual_amount_paise: number | null; habit: string | null; badges: string[];
  months: { label: string; total_paise: number }[];
  payments: { id: number; amount_paise: number; method: string; paid_at: number; label: string | null; category: string | null }[];
  ledger: { id: number; kind: string; amount_paise: number; note: string | null; created_at: number; by: string | null }[];
  bills: { id: number; number: string; total_paise: number; status: string; created_at: number; due_date: number | null }[];
  recurring: { id: number; amount_paise: number; frequency: string; day: number; grace_days: number; call_remind: number; active: number }[];
  calls: { id: number; status: string; outcome: string | null; promised_date: number | null; summary: string | null; created_at: number }[];
}

const DOW = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function fmtHour(h: number): string {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60 / 15) * 15;
  const hour12 = hh % 12 || 12;
  return `${hour12}:${String(mm % 60).padStart(2, "0")} ${hh >= 12 ? "pm" : "am"}`;
}

export function profile(id: number): Profile | null {
  const customer = getCustomer(id);
  if (!customer) return null;
  const payments = all<Profile["payments"][number]>(
    "select id, amount_paise, method, paid_at, label, category from payments where customer_id = ? order by paid_at desc",
    id,
  );
  const t = today();
  const recent = payments.filter((p) => istDay(p.paid_at) > t - 60);
  const total = payments.reduce((s, p) => s + p.amount_paise, 0);
  const usual = median(recent.map((p) => p.amount_paise));

  // Payment habit: how often and around what time.
  let habit: string | null = null;
  const badges: string[] = [];
  if (recent.length >= 4) {
    const days = new Set(recent.map((p) => istDay(p.paid_at))).size;
    const perWeek = (days / 60) * 7;
    const hours = recent.map((p) => istHour(p.paid_at) + new Date(p.paid_at).getUTCMinutes() / 60);
    const hourMed = median(hours.map((h) => Math.round(h * 4) / 4))!;
    const amt = usual ? `₹${Math.round(usual / 100)}` : "";
    if (perWeek >= 4.5) habit = `${amt} daily, around ${fmtHour(hourMed)}`;
    else if (perWeek >= 0.8) {
      const dows = recent.map((p) => new Date(p.paid_at + 5.5 * 3600_000).getUTCDay());
      const counts = new Map<number, number>();
      dows.forEach((d) => counts.set(d, (counts.get(d) ?? 0) + 1));
      const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
      habit = top && top[1] / dows.length > 0.5
        ? `${amt} every ${DOW[top[0]]}, around ${fmtHour(hourMed)}`
        : `${amt}, ${Math.round(perWeek)} times a week`;
    } else habit = `${amt} now and then`;
    if (perWeek >= 4.5 || (perWeek >= 0.8 && recent.length >= 8)) badges.push("Regular");
  }
  const lastPaid = payments[0]?.paid_at ?? null;
  if (badges.includes("Regular") && lastPaid && t - istDay(lastPaid) >= 7) badges.push("Gone quiet");
  if (total >= 2_000_000) badges.push("Top customer");
  if (istDay(customer.created_at) > t - 30) badges.push("New");
  const due = customerDue(id)!;
  if (due.oldest_days > 15 && due.total_paise > 0) badges.push("Late payer");

  const months: Profile["months"] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now() + 5.5 * 3600_000);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() - i;
    const start = Date.UTC(y, m, 1) - 5.5 * 3600_000;
    const end = Date.UTC(y, m + 1, 1) - 5.5 * 3600_000;
    const sum = payments.filter((p) => p.paid_at >= start && p.paid_at < end).reduce((s, p) => s + p.amount_paise, 0);
    months.push({ label: new Date(Date.UTC(y, m, 1)).toLocaleString("en-IN", { month: "short", timeZone: "UTC" }), total_paise: sum });
  }

  return {
    customer, due, total_paid_paise: total, payments_count: payments.length, last_paid_at: lastPaid,
    usual_amount_paise: usual, habit, badges, months,
    payments: payments.slice(0, 60),
    ledger: all<Profile["ledger"][number]>(
      `select l.id, l.kind, l.amount_paise, l.note, l.created_at, u.name as by from ledger l
        left join users u on u.id = l.created_by where l.customer_id = ? and l.undone = 0 order by l.created_at desc limit 50`,
      id,
    ),
    bills: all<Profile["bills"][number]>(
      "select id, number, total_paise, status, created_at, due_date from bills where customer_id = ? and undone = 0 order by created_at desc",
      id,
    ),
    recurring: all<Profile["recurring"][number]>(
      "select id, amount_paise, frequency, day, grace_days, call_remind, active from recurring where customer_id = ? and active = 1",
      id,
    ),
    calls: all<Profile["calls"][number]>(
      "select id, status, outcome, promised_date, summary, created_at from calls where customer_id = ? order by created_at desc limit 10",
      id,
    ),
  };
}

export interface CustomerRow { id: number; name: string; phone: string | null; due_paise: number; oldest_days: number; last_paid_at: number | null }

export function customerList(q = ""): CustomerRow[] {
  const term = q.trim().toLowerCase();
  const digits = term.replace(/\D/g, "");
  const rows = all<{ id: number; name: string; phone: string | null; last_paid_at: number | null }>(
    `select c.id, c.name, c.phone, (select max(paid_at) from payments p where p.customer_id = c.id) as last_paid_at
       from customers c where c.merged_into is null order by c.name`,
  ).filter((c) => !term || c.name.toLowerCase().includes(term) || (digits.length >= 3 && (c.phone ?? "").includes(digits)));
  return rows.map((c) => {
    const d = customerDue(c.id)!;
    return { ...c, due_paise: d.total_paise, oldest_days: d.oldest_days };
  });
}

/** Payments total for a customer between two IST days (inclusive). */
export function paidBetween(customerId: number, fromDay: number, toDay: number): { total: number; count: number } {
  const r = one<{ total: number | null; count: number }>(
    "select sum(amount_paise) as total, count(*) as count from payments where customer_id = ? and paid_at >= ? and paid_at < ?",
    customerId, istDayStart(fromDay), istDayStart(toDay + 1),
  )!;
  return { total: r.total ?? 0, count: r.count };
}

export function promisedToday(): { customer_id: number; name: string; amount_paise: number | null; promised_date: number }[] {
  const t = today();
  return all<{ customer_id: number; name: string; amount_paise: number | null; promised_date: number }>(
    `select c.id as customer_id, c.name, k.amount_paise, k.promised_date from calls k join customers c on c.id = k.customer_id
      where k.kind = 'customer' and k.promised_date is not null and k.promised_date <= ? and k.promised_date >= ?
      order by k.promised_date`,
    istDayStart(t) + DAY - 1, istDayStart(t - 7),
  ).filter((r) => (customerDue(r.customer_id)?.total_paise ?? 0) > 0);
}
