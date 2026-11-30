import { getSetting } from "@/lib/db";
import { aiConfigured } from "@/lib/ai";
import { realCallsConfigured } from "@/lib/calls";
import { emailConfigured } from "@/lib/email";
import { clockOffsetDays, now } from "@/lib/clock";
import { route } from "@/lib/route";
import { merchantUpi } from "@/lib/bills";

export const GET = route("user", async (_req, _ctx, user) => ({
  user,
  shop: { name: getSetting("shop_name"), upi: merchantUpi(), city: getSetting("shop_city") },
  features: {
    ai: aiConfigured(),
    real_customer_calls: realCallsConfigured("customer"),
    real_supplier_calls: realCallsConfigured("supplier"),
    email: emailConfigured(),
    voice: Boolean(process.env.SARVAM_API_KEY),
  },
  clock: { offset_days: clockOffsetDays(), now: now() },
}));
