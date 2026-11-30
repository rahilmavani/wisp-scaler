type P<T> = { params: Promise<T> };
import { markOrderPaid } from "@/lib/suppliers";
import { idParam, route } from "@/lib/route";

export const POST = route<P<{ id: string }>>("owner", async (_req, ctx) => {
  markOrderPaid(idParam((await ctx.params).id));
  return { ok: true };
});
