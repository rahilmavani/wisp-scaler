import { home } from "@/lib/dashboard";
import { pendingApprovals } from "@/lib/agent";
import { route } from "@/lib/route";

export const GET = route("user", async (_req, _ctx, user) => ({
  ...home(user!.role, user!.id),
  approvals: user!.role === "owner" ? pendingApprovals() : [],
}));
