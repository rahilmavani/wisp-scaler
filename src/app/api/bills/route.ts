import { createBill, listBills, type BillItem } from "@/lib/bills";
import { findItem } from "@/lib/match";
import { body, route } from "@/lib/route";

export const GET = route("user", async (req) => {
  const status = new URL(req.url).searchParams.get("status") ?? "all";
  return { bills: listBills(status) };
});

export const POST = route("user", async (req, _ctx, user) => {
  const b = await body<{ customer_id: number | null; items: { name: string; qty: number; price_rupees?: number }[]; gst_number?: string; due_days?: number }>(req);
  const items: BillItem[] = (b.items ?? []).filter((i) => i.name && i.qty > 0).map((i) => {
    const it = findItem(i.name);
    const price = i.price_rupees != null ? Math.round(i.price_rupees * 100) : it?.price_paise ?? 0;
    return { name: it?.name ?? i.name, qty: i.qty, unit: it?.unit ?? "", price_paise: price, total_paise: Math.round(price * i.qty) };
  });
  if (!items.length) return Response.json({ error: "Kam se kam ek item chahiye" }, { status: 400 });
  return { bill: createBill({ customerId: b.customer_id ?? null, items, gstNumber: b.gst_number || null, dueDays: b.due_days ?? 7, userId: user!.id }) };
});
