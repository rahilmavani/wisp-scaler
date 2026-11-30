import { recentRequests, supplierOverview } from "@/lib/suppliers";
import { route } from "@/lib/route";

export const GET = route("owner", async () => ({ suppliers: supplierOverview(), requests: recentRequests() }));
