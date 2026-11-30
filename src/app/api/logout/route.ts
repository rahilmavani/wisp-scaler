import { logout } from "@/lib/auth";
import { route } from "@/lib/route";

export const POST = route("public", async () => {
  await logout();
  return { ok: true };
});
