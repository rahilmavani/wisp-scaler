import { undoAction } from "@/lib/agent";
import { body, route } from "@/lib/route";

export const POST = route("user", async (req, _ctx, user) => {
  const { action_id } = await body<{ action_id?: number }>(req);
  return { ok: undoAction(user!.id, action_id) };
});
