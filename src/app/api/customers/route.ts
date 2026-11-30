import { addCustomer, customerList } from "@/lib/customers";
import { body, route } from "@/lib/route";

export const GET = route("user", async (req) => {
  const q = new URL(req.url).searchParams.get("q") ?? "";
  return { customers: customerList(q) };
});

export const POST = route("user", async (req) => {
  const { name, phone, email } = await body<{ name: string; phone?: string; email?: string }>(req);
  if (!name?.trim()) return Response.json({ error: "Name is required" }, { status: 400 });
  return { customer: addCustomer(name, phone ?? null, email ?? null) };
});
