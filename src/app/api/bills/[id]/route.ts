type P<T> = { params: Promise<T> };
import { billView } from "@/lib/bills";
import { idParam, route } from "@/lib/route";

export const GET = route<P<{ id: string }>>("user", async (_req, ctx) => {
  const b = billView(idParam((await ctx.params).id));
  if (!b) return Response.json({ error: "Not found" }, { status: 404 });
  return b;
});
