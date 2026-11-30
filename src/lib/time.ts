/** Time helpers. Everything is stored as epoch ms and shown in IST (UTC+5:30, no daylight saving). */

export const DAY = 86_400_000;
export const HOUR = 3_600_000;
export const IST_OFFSET = 5.5 * HOUR;

/** Days since the epoch for the IST calendar date that contains `ms`. */
export function istDay(ms: number): number {
  return Math.floor((ms + IST_OFFSET) / DAY);
}

/** Epoch ms of IST midnight that starts IST day number `day`. */
export function istDayStart(day: number): number {
  return day * DAY - IST_OFFSET;
}

export function istHour(ms: number): number {
  return new Date(ms + IST_OFFSET).getUTCHours();
}

/** 0 = Sunday … 6 = Saturday, in IST. */
export function istWeekday(ms: number): number {
  return new Date(ms + IST_OFFSET).getUTCDay();
}

export function istParts(ms: number): { y: number; m: number; d: number } {
  const t = new Date(ms + IST_OFFSET);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth(), d: t.getUTCDate() };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function fmtDate(ms: number): string {
  const { m, d } = istParts(ms);
  return `${d} ${MONTHS[m]}`;
}

export function fmtTime(ms: number): string {
  const t = new Date(ms + IST_OFFSET);
  let h = t.getUTCHours();
  const min = t.getUTCMinutes();
  const ampm = h >= 12 ? "pm" : "am";
  h = h % 12 || 12;
  return `${h}:${String(min).padStart(2, "0")} ${ampm}`;
}

export function fmtDateTime(ms: number): string {
  return `${fmtDate(ms)}, ${fmtTime(ms)}`;
}

export function monthLabel(ms: number): string {
  return MONTHS[istParts(ms).m];
}
