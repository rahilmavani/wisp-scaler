import { bus, type ShopEvent } from "@/lib/events";
import { currentUser } from "@/lib/auth";

/** Server-sent events: every open screen hears about bills paid, calls progressing and so on. */
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!(await currentUser())) return new Response("unauthorized", { status: 401 });
  const encoder = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const send = (e: ShopEvent) => {
        try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`)); } catch { /* closed */ }
      };
      const ping = setInterval(() => {
        try { controller.enqueue(encoder.encode(": ping\n\n")); } catch { /* closed */ }
      }, 20_000);
      bus().on("event", send);
      cleanup = () => { clearInterval(ping); bus().off("event", send); };
      req.signal.addEventListener("abort", () => { cleanup(); try { controller.close(); } catch { /* already */ } });
      controller.enqueue(encoder.encode(": hello\n\n"));
    },
    cancel() { cleanup(); },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" } });
}
