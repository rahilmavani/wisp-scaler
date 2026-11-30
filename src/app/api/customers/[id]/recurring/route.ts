type P<T> = { params: Promise<T> };
import { run } from "@/lib/db";
import { now } from "@/lib/clock";
import { emit } from "@/lib/events";
import { body, idParam, route } from "@/lib/route";

export const POST = route<P<{ id: string }>>("owner", async (req, ctx) => {
  const id = idParam((await ctx.params).id);
  const b = await body<{ amount_rupees: number; frequency: "weekly" | "monthly"; day: number; grace_days?: number; call_remind?: boolean }>(req);
  if (!(b.amount_rupees > 0)) return Response.json({ error: "Amount is required" }, { status: 400 });
  run("update recurring set active = 0 where customer_id = ?", id);
  run("insert into recurring (customer_id, amount_paise, frequency, day, grace_days, call_remind, created_at) values (?, ?, ?, ?, ?, ?, ?)",
    id, Math.round(b.amount_rupees * 100), b.frequency === "weekly" ? "weekly" : "monthly", Number(b.day) || 1, b.grace_days ?? 3, b.call_remind ? 1 : 0, now());
  emit({ type: "data" });
  return { ok: true };
});

export const DELETE = route<P<{ id: string }>>("owner", async (_req, ctx) => {
  run("update recurring set active = 0 where customer_id = ?", idParam((await ctx.params).id));
  emit({ type: "data" });
  return { ok: true };
});
