type P<T> = { params: Promise<T> };
import { mergeCustomers } from "@/lib/customers";
import { body, idParam, route } from "@/lib/route";

export const POST = route<P<{ id: string }>>("owner", async (req, ctx) => {
  const { into } = await body<{ into: number }>(req);
  mergeCustomers(idParam((await ctx.params).id), Number(into));
  return { ok: true };
});
