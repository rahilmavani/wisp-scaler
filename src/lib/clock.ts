import "server-only";
import { getSetting, setSetting } from "./db";
import { DAY, istDay } from "./time";

/**
 * The app's "now". A demo clock offset lets the owner jump days ahead to show recurring dues and
 * overdue reminders without waiting; it is 0 unless someone moves it from Settings.
 */
export function now(): number {
  return Date.now() + Number(getSetting("clock_offset_ms", "0"));
}

export function today(): number {
  return istDay(now());
}

export function shiftClock(days: number): void {
  const cur = Number(getSetting("clock_offset_ms", "0"));
  setSetting("clock_offset_ms", String(cur + days * DAY));
}

export function resetClock(): void {
  setSetting("clock_offset_ms", "0");
}

export function clockOffsetDays(): number {
  return Math.round(Number(getSetting("clock_offset_ms", "0")) / DAY);
}
