import "server-only";
import { all, one } from "./db";
import { now, today } from "./clock";
import { allDues, promisedToday } from "./customers";
import { istDay, istDayStart, istHour, istWeekday } from "./time";

/** Numbers for the Home screen. Every figure here comes straight from the payments table. */

export function sumBetween(fromDay: number, toDay: number): { total: number; count: number } {
  const r = one<{ total: number | null; count: number }>(
    "select sum(amount_paise) as total, count(*) as count from payments where paid_at >= ? and paid_at < ? and paid_at <= ?",
    istDayStart(fromDay), istDayStart(toDay + 1), now(),
  )!;
  return { total: r.total ?? 0, count: r.count };
}

export function trend(days: number): { day: number; total_paise: number }[] {
  const t = today();
  const rows = all<{ d: number; total: number }>(
    `select cast((paid_at + 19800000) / 86400000 as integer) as d, sum(amount_paise) as total from payments
      where paid_at >= ? and paid_at <= ? group by d`,
    istDayStart(t - days + 1), now(),
  );
  const map = new Map(rows.map((r) => [r.d, r.total]));
  return Array.from({ length: days }, (_, i) => {
    const d = t - days + 1 + i;
    return { day: istDayStart(d), total_paise: map.get(d) ?? 0 };
  });
}

export function peakHours(days = 30): { hour: number; total_paise: number }[] {
  const rows = all<{ paid_at: number; amount_paise: number }>(
    "select paid_at, amount_paise from payments where paid_at >= ? and paid_at <= ?",
    istDayStart(today() - days), now(),
  );
  const buckets = new Array(24).fill(0);
  for (const r of rows) buckets[istHour(r.paid_at)] += r.amount_paise;
  return buckets.map((total, hour) => ({ hour, total_paise: Math.round(total / days) })).filter((b) => b.hour >= 6 && b.hour <= 22);
}

export interface Alert { kind: "slow_day" | "gone_quiet" | "promise" | "overdue" | "limit"; text: string; customer_id?: number }

export function alerts(): Alert[] {
  const out: Alert[] = [];
  const t = today();
  const nowMs = now();
  // Slow day: compare sales so far today with the same weekday, up to the same hour, over the last 4 weeks.
  const hourNow = (nowMs - istDayStart(t)) / 3_600_000;
  if (hourNow >= 10) {
    const todaySoFar = one<{ s: number | null }>("select sum(amount_paise) as s from payments where paid_at >= ? and paid_at <= ?", istDayStart(t), nowMs)!.s ?? 0;
    const past: number[] = [];
    for (let w = 1; w <= 4; w++) {
      const d = t - 7 * w;
      past.push(one<{ s: number | null }>("select sum(amount_paise) as s from payments where paid_at >= ? and paid_at <= ?", istDayStart(d), istDayStart(d) + hourNow * 3_600_000)!.s ?? 0);
    }
    const avg = past.reduce((a, b) => a + b, 0) / past.length;
    if (avg > 0 && todaySoFar < avg * 0.8) {
      const pct = Math.round((1 - todaySoFar / avg) * 100);
      out.push({ kind: "slow_day", text: `Aaj ab tak ki sale pichhle ${["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][istWeekday(nowMs)]}s se ${pct}% kam hai.` });
    }
  }
  // Regulars who stopped coming: paid at least 12 times in the 60 days before, nothing in the last 7.
  const quiet = all<{ id: number; name: string; last: number; n: number }>(
    `select c.id, c.name, max(p.paid_at) as last, count(*) as n from customers c join payments p on p.customer_id = c.id
      where c.merged_into is null and p.paid_at >= ? group by c.id having n >= 12 and last < ?`,
    istDayStart(t - 67), istDayStart(t - 6),
  );
  for (const q of quiet) {
    out.push({ kind: "gone_quiet", text: `${q.name} roz aate the, ${t - istDay(q.last)} din se nahi aaye.`, customer_id: q.id });
  }
  for (const p of promisedToday()) {
    out.push({ kind: "promise", text: `${p.name} ne aaj pay karne ka promise kiya tha.`, customer_id: p.customer_id });
  }
  return out;
}

export function home(role: "owner" | "staff", userId: number) {
  const t = today();
  const weekStart = t - ((istWeekday(now()) + 6) % 7);
  const monthStart = istDay(Date.UTC(new Date(now() + 19800000).getUTCFullYear(), new Date(now() + 19800000).getUTCMonth(), 1));
  const todaySum = sumBetween(t, t);
  const repeat = one<{ n: number }>(
    `select count(distinct customer_id) as n from payments where paid_at >= ? and paid_at <= ? and customer_id is not null`,
    istDayStart(t), now(),
  )!.n;
  const dues = allDues();
  const latest = all<{ id: number; amount_paise: number; method: string; paid_at: number; label: string | null; category: string | null; customer_id: number | null; name: string | null }>(
    `select p.id, p.amount_paise, p.method, p.paid_at, p.label, p.category, p.customer_id, c.name from payments p
      left join customers c on c.id = p.customer_id where p.paid_at <= ? order by p.paid_at desc limit 12`,
    now(),
  );
  const staff = all<{ id: number; name: string }>("select id, name from users where role = 'staff'").map((u) => {
    const r = one<{ bills: number; billed: number | null }>(
      "select count(*) as bills, sum(total_paise) as billed from bills where created_by = ? and created_at >= ? and undone = 0", u.id, istDayStart(t),
    )!;
    const u2 = one<{ n: number; total: number | null }>(
      "select count(*) as n, sum(amount_paise) as total from ledger where created_by = ? and kind = 'udhaar' and created_at >= ? and undone = 0", u.id, istDayStart(t),
    )!;
    const p = one<{ total: number | null }>(
      "select sum(amount_paise) as total from payments where created_by = ? and paid_at >= ?", u.id, istDayStart(t),
    )!;
    return { id: u.id, name: u.name, bills: r.bills, billed_paise: r.billed ?? 0, udhaar_count: u2.n, udhaar_paise: u2.total ?? 0, collected_paise: p.total ?? 0 };
  });
  const base = {
    role,
    dues_total_paise: dues.reduce((s, d) => s + d.total_paise, 0),
    dues: dues.slice(0, 8),
    to_call: dues.filter((d) => d.oldest_days >= 15 && !d.do_not_call).slice(0, 5),
    promised: promisedToday(),
    latest,
  };
  if (role === "staff") {
    const me = staff.find((s) => s.id === userId);
    return { ...base, me, latest: latest.slice(0, 6) };
  }
  return {
    ...base,
    today: todaySum,
    week: sumBetween(weekStart, t),
    month: sumBetween(monthStart, t),
    repeat_customers: repeat,
    trend: { d7: trend(7), d30: trend(30), d90: trend(90) },
    peak: peakHours(),
    alerts: alerts(),
    staff,
  };
}

