type P<T> = { params: Promise<T> };
import { profile, updateCustomer } from "@/lib/customers";
import { requireOwner } from "@/lib/auth";
import { body, idParam, route } from "@/lib/route";

export const GET = route<P<{ id: string }>>("user", async (_req, ctx) => {
  const p = profile(idParam((await ctx.params).id));
  if (!p) return Response.json({ error: "Not found" }, { status: 404 });
  return p;
});

export const PATCH = route<P<{ id: string }>>("user", async (req, ctx, user) => {
  const id = idParam((await ctx.params).id);
  const b = await body<{ name?: string; phone?: string; email?: string; notes?: string; credit_limit_rupees?: number | null; do_not_call?: boolean }>(req);
  if ((b.credit_limit_rupees !== undefined || b.do_not_call !== undefined) && user!.role !== "owner") await requireOwner();
  return {
    customer: updateCustomer(id, {
      ...(b.name !== undefined ? { name: b.name } : {}),
      ...(b.phone !== undefined ? { phone: b.phone } : {}),
      ...(b.email !== undefined ? { email: b.email } : {}),
      ...(b.notes !== undefined ? { notes: b.notes } : {}),
      ...(b.credit_limit_rupees !== undefined ? { credit_limit_paise: b.credit_limit_rupees == null ? null : Math.round(b.credit_limit_rupees * 100) } : {}),
      ...(b.do_not_call !== undefined ? { do_not_call: b.do_not_call ? 1 : 0 } : {}),
    }),
  };
});
