import { pendingApprovals } from "@/lib/agent";
import { route } from "@/lib/route";

export const GET = route("owner", async () => ({ approvals: pendingApprovals() }));
