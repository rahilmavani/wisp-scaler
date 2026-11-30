import { getSetting, setSetting } from "@/lib/db";
import { body, route } from "@/lib/route";
import { merchantUpi } from "@/lib/bills";

// MERCHANT_UPI_ID in .env fixes the UPI ID; the field then shows it.
const values = () => ({ ...Object.fromEntries(KEYS.map((k) => [k, getSetting(k)])), merchant_upi: merchantUpi() });

const KEYS = ["shop_name", "merchant_upi", "shop_phone", "shop_city", "staff_udhaar_limit_paise", "call_start_hour", "call_end_hour"];

export const GET = route("owner", async () => values());

export const PATCH = route("owner", async (req) => {
  const b = await body<Record<string, string | number>>(req);
  for (const k of KEYS) if (b[k] !== undefined && String(b[k]).trim() !== "") setSetting(k, String(b[k]).trim());
  return values();
});
