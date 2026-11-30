import { sendLinkDuringCall, webhookSecret } from "@/lib/calls";

/** The voice agent's mid-call tool: body {"call_token": "..."}; the reply is what the agent says.
 * The tool URL carries ?token=<webhook secret> because Sarvam doesn't sign its requests. */
export async function POST(req: Request) {
  if (new URL(req.url).searchParams.get("token") !== webhookSecret()) return Response.json({ error: "forbidden" }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { call_token?: string };
  return Response.json(await sendLinkDuringCall(String(b.call_token ?? "")));
}
