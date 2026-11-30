type P<T> = { params: Promise<T> };
import { askToMatch, placeOrders } from "@/lib/suppliers";
import { body, idParam, route } from "@/lib/route";

export const POST = route<P<{ id: string; action: string }>>("owner", async (req, ctx, user) => {
  const { id: raw, action } = await ctx.params;
  const id = idParam(raw);
  const b = await body<{ supplier_id?: number }>(req);
  if (action === "order") return placeOrders(id, b.supplier_id ? Number(b.supplier_id) : "best", user!.id);
  if (action === "match") return { call_id: askToMatch(id, Number(b.supplier_id)) };
  return Response.json({ error: "Unknown action" }, { status: 404 });
});
