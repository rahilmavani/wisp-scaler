type P<T> = { params: Promise<T> };
import { decideApproval } from "@/lib/agent";
import { body, idParam, route } from "@/lib/route";

export const POST = route<P<{ id: string }>>("owner", async (req, ctx, user) => {
  const { approve } = await body<{ approve: boolean }>(req);
  return { result: decideApproval(idParam((await ctx.params).id), Boolean(approve), user!) };
});
