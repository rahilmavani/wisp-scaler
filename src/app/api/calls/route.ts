import { getCall, recentCalls } from "@/lib/calls";
import { route } from "@/lib/route";

export const GET = route("user", async (req) => {
  const ids = (new URL(req.url).searchParams.get("ids") ?? "").split(",").map(Number).filter((n) => n > 0);
  return { calls: ids.length ? ids.map((i) => getCall(i)).filter(Boolean) : recentCalls() };
});
