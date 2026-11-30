type P<T> = { params: Promise<T> };
import { billByToken, markPaid, upiUri } from "@/lib/bills";
import { getCustomer } from "@/lib/customers";
import { getSetting } from "@/lib/db";
import { route } from "@/lib/route";

/** The customer's pay page (no login). Paying here stands in for the UPI app's payment confirmation. */
export const GET = route<P<{ token: string }>>("public", async (_req, ctx) => {
  const b = billByToken((await ctx.params).token);
  if (!b) return Response.json({ error: "Link nahi mila" }, { status: 404 });
  const c = b.customer_id ? getCustomer(b.customer_id) : undefined;
  return {
    shop: getSetting("shop_name"), number: b.number, items: b.items, total_paise: b.total_paise, gst_paise: b.gst_paise,
    status: b.status, customer: c?.name ?? null, upi_uri: upiUri(b.total_paise, `Bill ${b.number}`), upi_id: getSetting("merchant_upi"),
  };
});

export const POST = route<P<{ token: string }>>("public", async (_req, ctx) => {
  const b = billByToken((await ctx.params).token);
  if (!b) return Response.json({ error: "Link nahi mila" }, { status: 404 });
  if (b.status === "cancelled") return Response.json({ error: "Yeh bill cancel ho chuka hai" }, { status: 400 });
  markPaid(b.id, "upi_link");
  return { ok: true };
});
