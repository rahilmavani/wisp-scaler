import { resetDemo } from "@/lib/db";
import { resetClock, shiftClock, clockOffsetDays } from "@/lib/clock";
import { forceJobs } from "@/lib/jobs";
import { emit } from "@/lib/events";
import { body, route } from "@/lib/route";

/** Demo controls for the owner: move the shop clock ahead (to show recurring dues and overdue
 * reminders) or reload the demo data. */
export const POST = route("owner", async (req) => {
  const b = await body<{ action: "clock" | "clock_reset" | "reset"; days?: number }>(req);
  if (b.action === "clock") shiftClock(Math.max(-30, Math.min(30, Number(b.days) || 1)));
  if (b.action === "clock_reset") resetClock();
  if (b.action === "reset") resetDemo();
  const jobs = forceJobs();
  emit({ type: "data" });
  return { offset_days: clockOffsetDays(), jobs };
});
