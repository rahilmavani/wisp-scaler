import { recordSarvamOutcome, webhookSecret } from "@/lib/calls";

/** Sarvam posts each call's outcome here when it ends. */
export async function POST(req: Request) {
  if (new URL(req.url).searchParams.get("token") !== webhookSecret()) return Response.json({ error: "forbidden" }, { status: 403 });
  const payload = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  return Response.json(await recordSarvamOutcome(payload));
}
