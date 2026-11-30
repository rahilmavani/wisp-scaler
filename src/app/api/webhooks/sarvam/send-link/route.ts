import { sendLinkDuringCall } from "@/lib/calls";

/** The voice agent's mid-call tool: body {"call_token": "..."}; the reply is what the agent says. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { call_token?: string };
  return Response.json(sendLinkDuringCall(String(b.call_token ?? "")));
}
