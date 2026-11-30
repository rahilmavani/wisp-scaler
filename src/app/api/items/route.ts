import { items } from "@/lib/match";
import { route } from "@/lib/route";

export const GET = route("user", async () => ({ items: items() }));
