import { route, body } from "@/lib/route";

/** Sarvam Bulbul text-to-speech when SARVAM_API_KEY is set. Without it the app returns 204 and the
 * browser's own voice reads the reply. */
const CODES: Record<string, string> = { hi: "hi-IN", en: "en-IN", mr: "mr-IN", gu: "gu-IN", kn: "kn-IN", ta: "ta-IN", te: "te-IN", bn: "bn-IN", pa: "pa-IN", ml: "ml-IN", od: "od-IN" };

export const POST = route("user", async (req) => {
  const key = process.env.SARVAM_API_KEY;
  if (!key) return new Response(null, { status: 204 });
  const { text, lang } = await body<{ text: string; lang: string }>(req);
  if (!text?.trim()) return new Response(null, { status: 204 });
  const res = await fetch("https://api.sarvam.ai/text-to-speech", {
    method: "POST",
    headers: { "api-subscription-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({
      text: text.slice(0, 1500), model: "bulbul:v3", speaker: process.env.SARVAM_SPEAKER || "priya",
      target_language_code: CODES[lang] ?? "hi-IN", output_audio_codec: "mp3", pace: 1.05,
    }),
  });
  if (!res.ok) {
    console.error("sarvam tts", res.status, (await res.text()).slice(0, 200));
    return new Response(null, { status: 204 });
  }
  const data = (await res.json()) as { audios?: string[] };
  const audio = Buffer.from((data.audios ?? []).join(""), "base64");
  return new Response(audio, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
});
