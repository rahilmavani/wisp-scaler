type P<T> = { params: Promise<T> };
import { billView, cancelBill, getBill, markPaid, remindBill, sendBill } from "@/lib/bills";
import { callCustomer, withinCallHours } from "@/lib/calls";
import { requireOwner } from "@/lib/auth";
import { idParam, route } from "@/lib/route";

export const POST = route<P<{ id: string; action: string }>>("user", async (req, ctx, user) => {
  const { id: raw, action } = await ctx.params;
  const id = idParam(raw);
  const b = getBill(id);
  if (!b) return Response.json({ error: "Not found" }, { status: 404 });
  switch (action) {
    case "whatsapp": return { ...(await sendBill(id, "whatsapp")), bill: billView(id) };
    case "email": return { ...(await sendBill(id, "email")), bill: billView(id) };
    case "remind": return { ...(await remindBill(id)), bill: billView(id) };
    case "paid": markPaid(id, "manual", user!.name); return { bill: billView(id) };
    case "cancel": await requireOwner(); cancelBill(id); return { bill: billView(id) };
    case "call": {
      await requireOwner();
      if (!b.customer_id) return Response.json({ error: "Bill pe customer nahi hai" }, { status: 400 });
      if (!withinCallHours()) return Response.json({ error: "Abhi call ka time nahi hai" }, { status: 400 });
      return { call_id: await callCustomer(b.customer_id, { billId: id }) };
    }
  }
  void req;
  return Response.json({ error: "Unknown action" }, { status: 404 });
});
