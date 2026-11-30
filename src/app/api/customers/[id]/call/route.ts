type P<T> = { params: Promise<T> };
import { callCustomer, withinCallHours } from "@/lib/calls";
import { customerDue } from "@/lib/customers";
import { idParam, route } from "@/lib/route";

export const POST = route<P<{ id: string }>>("owner", async (_req, ctx) => {
  const id = idParam((await ctx.params).id);
  const d = customerDue(id);
  if (!d || d.total_paise <= 0) return Response.json({ error: "Kuch baaki nahi hai" }, { status: 400 });
  if (d.do_not_call) return Response.json({ error: "Is customer ko call na karne ka setting hai" }, { status: 400 });
  if (!withinCallHours()) return Response.json({ error: "Abhi call ka time nahi hai" }, { status: 400 });
  return { call_id: await callCustomer(id) };
});
