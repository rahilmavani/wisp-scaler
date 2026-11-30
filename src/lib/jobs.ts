import "server-only";
import { all, one, run } from "./db";
import { now, today } from "./clock";
import { emit } from "./events";
import { createBill, markOverdue } from "./bills";
import { staleDemoCalls } from "./calls";
import { istDay, istDayStart, istParts, DAY } from "./time";

/**
 * Background work, run at most once a minute from any request (and from /api/jobs/tick):
 *  - each recurring due becomes a bill 3 days before its due date
 *  - a bill unpaid after due date + grace days becomes overdue and gets exactly one reminder
 */

type G = typeof globalThis & { __hisaabJobsAt?: number };

export function maybeRunJobs(): void {
  const g = globalThis as G;
  const t = Date.now();
  if (g.__hisaabJobsAt && t - g.__hisaabJobsAt < 60_000) return;
  g.__hisaabJobsAt = t;
  try {
    runJobs();
  } catch (e) {
    console.error("jobs failed", e);
  }
}

export function forceJobs(): ReturnType<typeof runJobs> {
  (globalThis as G).__hisaabJobsAt = Date.now();
  return runJobs();
}

/** Due dates of a schedule from `fromDay` to `toDay` (IST day numbers). */
function dueDays(freq: string, day: number, fromDay: number, toDay: number): number[] {
  const out: number[] = [];
  for (let d = fromDay; d <= toDay; d++) {
    const ms = istDayStart(d) + 6 * 3_600_000;
    if (freq === "weekly" && new Date(ms + 19_800_000).getUTCDay() === day % 7) out.push(d);
    if (freq === "monthly") {
      const { y, m, d: dom } = istParts(ms);
      const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
      if (dom === Math.min(day, last)) out.push(d);
    }
  }
  return out;
}

export function runJobs(): { created: string[]; overdue: number[] } {
  const created: string[] = [];
  const t = today();
  const schedules = all<{ id: number; customer_id: number; amount_paise: number; frequency: string; day: number; created_at: number }>(
    "select id, customer_id, amount_paise, frequency, day, created_at from recurring where active = 1",
  );
  for (const s of schedules) {
    const from = Math.max(t - 10, istDay(s.created_at));
    for (const d of dueDays(s.frequency, s.day, from, t + 3)) {
      const due = istDayStart(d);
      const exists = one("select 1 from bills where recurring_id = ? and due_date = ?", s.id, due);
      if (exists) continue;
      const b = createBill({
        customerId: s.customer_id,
        items: [{ name: s.frequency === "monthly" ? "Mahine ka saaman" : "Hafte ka saaman", qty: 1, unit: "", price_paise: s.amount_paise, total_paise: s.amount_paise }],
        userId: null, recurringId: s.id, dueDate: due, createdAt: Math.min(now(), due - 3 * DAY + 10 * 3_600_000),
      });
      run("update bills set sent_via = 'whatsapp' where id = ?", b.id);
      run("insert into bill_events (bill_id, at, kind, text) values (?, ?, 'sent', 'Bill apne aap WhatsApp pe bheja (recurring)')", b.id, now());
      created.push(b.number);
    }
  }
  const overdue = markOverdue();
  staleDemoCalls();
  if (created.length || overdue.length) emit({ type: "data" });
  return { created, overdue };
}
