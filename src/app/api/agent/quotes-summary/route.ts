import { quotesSummary } from "@/lib/agent";
import type { Lang } from "@/lib/lang";
import { body, route } from "@/lib/route";

export const POST = route("owner", async (req, _ctx, user) => {
  const { request_id, lang } = await body<{ request_id: number; lang?: Lang }>(req);
  return quotesSummary(user!, Number(request_id), lang ?? "hi");
});
