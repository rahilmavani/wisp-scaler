import { handleUtterance } from "@/lib/agent";
import { body, route } from "@/lib/route";

export const POST = route("user", async (req, _ctx, user) => {
  const { text } = await body<{ text: string }>(req);
  if (!text || typeof text !== "string") return Response.json({ error: "text missing" }, { status: 400 });
  return handleUtterance(user!, text.slice(0, 600));
});
