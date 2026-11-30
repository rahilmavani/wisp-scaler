import { startQuoteRequest, type WantLine } from "@/lib/suppliers";
import { findItem } from "@/lib/match";
import { body, route } from "@/lib/route";

export const POST = route("owner", async (req, _ctx, user) => {
  const b = await body<{ items: { name: string; qty: number }[] }>(req);
  const want: WantLine[] = (b.items ?? []).filter((i) => i.name && i.qty > 0).map((i) => {
    const it = findItem(i.name);
    return { name: it?.name ?? i.name, qty: i.qty, unit: it?.unit ?? "piece", item_id: it?.id ?? null };
  });
  if (!want.length) return Response.json({ error: "Items are required" }, { status: 400 });
  return startQuoteRequest(want, user!.id);
});
