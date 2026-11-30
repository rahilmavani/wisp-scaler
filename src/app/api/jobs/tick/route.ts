import { forceJobs } from "@/lib/jobs";

/** For an external cron: POST with header X-Cron-Secret: $CRON_SECRET. Jobs also run on normal traffic. */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("x-cron-secret") !== secret) return Response.json({ error: "forbidden" }, { status: 403 });
  return Response.json(forceJobs());
}
