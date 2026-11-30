import { all, getSetting } from "@/lib/db";
import { route } from "@/lib/route";

/** For the login screen: who can log in (no PINs). */
export const GET = route("public", async () => ({
  shop: getSetting("shop_name"),
  users: all<{ id: number; name: string; role: string }>("select id, name, role from users order by id"),
}));
