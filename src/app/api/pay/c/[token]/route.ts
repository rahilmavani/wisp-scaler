type P<T> = { params: Promise<T> };
import { one, getSetting } from "@/lib/db";
import { payCustomerLink, upiUri, merchantUpi } from "@/lib/bills";
import { getCustomer } from "@/lib/customers";
import { route } from "@/lib/route";

export const GET = route<P<{ token: string }>>("public", async (_req, ctx) => {
  const link = one<{ customer_id: number; amount_paise: number; status: string }>("select customer_id, amount_paise, status from pay_links where token = ?", (await ctx.params).token);
  if (!link) return Response.json({ error: "Link not found" }, { status: 404 });
  return {
    shop: getSetting("shop_name"), customer: getCustomer(link.customer_id)?.name ?? null, total_paise: link.amount_paise, status: link.status,
    upi_uri: upiUri(link.amount_paise, "Baaki payment"), upi_id: merchantUpi(), items: [], number: null, gst_paise: 0,
  };
});

export const POST = route<P<{ token: string }>>("public", async (_req, ctx) => {
  payCustomerLink((await ctx.params).token);
  return { ok: true };
});
