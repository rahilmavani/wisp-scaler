type P<T> = { params: Promise<T> };
import { quoteRequest } from "@/lib/suppliers";
import { getCall } from "@/lib/calls";
import { idParam, route } from "@/lib/route";

export const GET = route<P<{ id: string }>>("owner", async (_req, ctx) => {
  const r = quoteRequest(idParam((await ctx.params).id));
  if (!r) return Response.json({ error: "Not found" }, { status: 404 });
  return { ...r, calls: r.callIds.map((i) => getCall(i)) };
});
