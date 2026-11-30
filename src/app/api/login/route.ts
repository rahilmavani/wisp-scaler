import { login } from "@/lib/auth";
import { body, route } from "@/lib/route";

export const POST = route("public", async (req) => {
  const { user_id, pin } = await body<{ user_id: number; pin: string }>(req);
  const u = await login(Number(user_id), String(pin ?? ""));
  if (!u) return Response.json({ error: "PIN galat hai" }, { status: 401 });
  return { user: u };
});
