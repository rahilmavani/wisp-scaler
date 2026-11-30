import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { all } from "./db";
import { INTENT_KINDS, type Intent } from "./intent";
import { LANG_NAMES, type Lang } from "./lang";
import type { Said } from "./replies";

/**
 * Claude reads the sentence Wispr Flow typed and turns it into one structured intent. It never
 * writes numbers into replies: replies come from templates filled with the shop's own data. For
 * languages other than Hindi and English, Claude translates the finished reply, and a guard checks
 * that every number survived the translation unchanged.
 */

export function aiConfigured(): boolean {
  return Boolean(process.env.OPENAI_API_KEY || process.env.OPENROUTER_API_KEY || process.env.ANTHROPIC_API_KEY);
}

/** Which model answers: OpenAI (OPENAI_API_KEY + OPENAI_MODEL), else OpenRouter (OPENROUTER_API_KEY +
 * OPENROUTER_MODEL), else Anthropic directly. OpenAI and OpenRouter share the chat-completions shape. */
function compatProvider(): { url: string; key: string; model: string } | null {
  const e = process.env;
  if (e.OPENAI_API_KEY) return { url: "https://api.openai.com/v1/chat/completions", key: e.OPENAI_API_KEY, model: e.OPENAI_MODEL || "gpt-5" };
  if (e.OPENROUTER_API_KEY) return { url: "https://openrouter.ai/api/v1/chat/completions", key: e.OPENROUTER_API_KEY, model: e.OPENROUTER_MODEL || "anthropic/claude-sonnet-5.5" };
  return null;
}

/** JSON Schema for strict structured output: every object closed, every key required. */
function strictSchema(schema: z.ZodType): Record<string, unknown> {
  const close = (n: unknown): unknown => {
    if (Array.isArray(n)) return n.map(close);
    if (!n || typeof n !== "object") return n;
    const o = Object.fromEntries(Object.entries(n).filter(([k]) => k !== "$schema").map(([k, v]) => [k, close(v)]));
    if (o.type === "object" && o.properties) {
      o.additionalProperties = false;
      o.required = Object.keys(o.properties as object);
    }
    return o;
  };
  return close(z.toJSONSchema(schema)) as Record<string, unknown>;
}

async function structured<T>(model: string, system: string, user: string, schema: z.ZodType<T>, name: string): Promise<T | null> {
  const p = compatProvider();
  if (p) {
    const openai = p.url.includes("api.openai.com");
    const res = await fetch(p.url, {
      method: "POST",
      signal: AbortSignal.timeout(20_000),
      headers: { Authorization: `Bearer ${p.key}`, "Content-Type": "application/json", "X-Title": "Hisaab Bolo" },
      body: JSON.stringify({
        model: p.model,
        ...(openai ? { reasoning_effort: "low" } : { max_tokens: 1024, reasoning: { effort: "low" } }),
        messages: [{ role: "system", content: system }, { role: "user", content: user }],
        response_format: { type: "json_schema", json_schema: { name, strict: true, schema: strictSchema(schema) } },
      }),
    });
    if (!res.ok) throw new Error(`${openai ? "OpenAI" : "OpenRouter"} ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = body.choices?.[0]?.message?.content ?? "";
    const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
    const parsed = schema.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : null;
  }
  const res = await anthropic().messages.parse({
    model,
    max_tokens: 1024,
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: user }],
    output_config: { format: zodOutputFormat(schema), effort: "low" },
  });
  return (res.parsed_output as T | null) ?? null;
}

const PRIMARY = process.env.CLAUDE_MODEL || "claude-haiku-5-5";
const RETRY = process.env.CLAUDE_RETRY_MODEL || "claude-sonnet-5-5";

let client: Anthropic | null = null;
function anthropic(): Anthropic {
  if (!client) client = new Anthropic({ maxRetries: 1, timeout: 15_000 });
  return client;
}

const IntentSchema = z.object({
  kind: z.enum(INTENT_KINDS as [string, ...string[]]),
  lang: z.enum(["hi", "en", "mr", "gu", "kn", "ta", "te", "bn", "pa", "ml", "od"]),
  customer: z.string().nullable(),
  amount: z.number().nullable(),
  items: z.array(z.object({ name: z.string(), qty: z.number(), unit: z.string().nullable() })),
  range: z.object({
    preset: z.enum(["today", "yesterday", "this_week", "last_week", "this_month", "last_month", "last_n_days", "last_n_months"]),
    n: z.number().nullable(),
  }).nullable(),
  frequency: z.enum(["weekly", "monthly"]).nullable(),
  day: z.number().nullable(),
  supplier: z.string().nullable(),
  min_days: z.number().nullable(),
  method: z.enum(["cash", "upi"]).nullable(),
  phone: z.string().nullable(),
  send_via: z.enum(["whatsapp", "email"]).nullable(),
  multiple: z.boolean(),
});

function systemPrompt(): string {
  // Stable across requests (catalog only changes when the owner edits it), so it caches well.
  const items = all<{ name: string; aliases: string; unit: string }>("select name, aliases, unit from items order by name");
  const sups = all<{ name: string }>("select name from suppliers order by name");
  const customers = all<{ name: string }>("select name from customers where merged_into is null order by name");
  return `You turn one sentence from an Indian shop owner into one structured intent for "Hisaab Bolo", a voice assistant for small shops.
The sentence comes from speech-to-text (Wispr Flow). It may be Hindi, Hinglish, English, Marathi, Gujarati, Kannada, Tamil, Telugu, Bengali or mixed, in any script. Names may be misspelled.

Intents:
- create_bill: owner lists items for a customer ("2 kilo cheeni, ek Fortune tel, Verma ji ke liye"). items[] with qty and unit; customer if named; send_via email only if they say email.
- add_udhaar: give credit / write in the khata ("Ramesh ko 340 udhaar likho"). customer + amount.
- record_payment: customer paid money ("Sunita ne 500 diye"). method cash if they say cash/nakad.
- set_limit: credit limit for a customer ("Ramesh ka limit 1500 rakho").
- set_recurring: a fixed due every month or week ("Sunita ka har mahine 1 tareekh ko 800"). frequency, day (day of month 1-31, or weekday 0=Sunday..6=Saturday), amount.
- remind_dues: call everyone who owes ("jinka 15 din se zyada baaki hai sabko yaad dila do"). min_days (default 15).
- call_customer: call one named customer about their dues.
- supplier_quotes: the shop needs stock and wants rates ("20 kilo chawal, 10 litre tel chahiye"). items[]. No customer.
- supplier_match: ask a supplier to match the best rate ("Agarwal ko match karne bolo"). supplier.
- order_best: place the stock order on the best rates ("order kar do").
- sales: money received in a period ("aaj kitna aaya", "is hafte kaisa gaya"). range.
- customer_summary: what one customer paid in a period ("Sunita ne 3 mahine mein kitna diya"). customer + range.
- customer_due: what one customer still owes ("Ramesh ka kitna baaki hai").
- list_dues: who owes money ("kaun kaun baaki hai"). min_days if said.
- add_customer: add a new customer. customer = their name, phone if said.
- set_price: set an item's selling price ("Maggi ka rate 15 hai"). items[0] = the item, amount = price.
- approve / reject: the owner approves or declines a staff request.
- yes / no: a short confirmation or refusal ("haan", "theek hai", "nahi", "ruko"). A correction like "nahi, 430" is kind=yes with amount=430.
- undo: "galat hai", "undo", "wapas lo".
- help: what can you do.
- off_topic: not about this shop's money, customers, bills, stock or suppliers.
- unclear: you cannot tell what they want.

Rules:
- Exactly one intent. If the sentence asks for two different actions, return the first one and set multiple=true.
- Amounts are rupees as numbers. Spoken numbers: "dedh sau"=150, "dhai sau"=250, "saade teen sau"=350, "paanch sau bees"=520, "two-fifty"=250, "do hazaar"=2000.
- Names in Roman letters as the person would write them (रमेश → Ramesh). Use the name exactly as said; do not add a surname that wasn't said.
- Item names: map to the catalog name below when it is clearly the same thing (sugar/chini → Cheeni, oil/tel → Fortune tel). Units: kg, litre, packet, piece.
- range: today, yesterday, this_week, last_week, this_month, last_month, last_n_days (n), last_n_months (n). "3 mahine mein" = last_n_months n=3.
- lang: the language the owner spoke (hi for Hindi and Hinglish, en for English, otherwise the language code).
- Use null for anything not said. items is [] when there are none.

Catalog items: ${items.map((i) => `${i.name} (${i.unit}; also ${i.aliases.split(",").slice(0, 4).join(", ")})`).join("; ")}.
Suppliers: ${sups.map((s) => s.name).join(", ")}.
Customers: ${customers.map((c) => c.name).join(", ")}.`;
}

export async function parseWithClaude(text: string, context: string | null): Promise<{ intent: Intent; lang: Lang } | null> {
  if (!aiConfigured()) return null;
  const user = context ? `The app just asked: "${context}"\nOwner said: ${text}` : `Owner said: ${text}`;
  const models = compatProvider() ? ["compat", "compat"] : [PRIMARY, RETRY];
  for (const model of models) {
    try {
      const out = await structured(model, systemPrompt(), user, IntentSchema, "intent");
      if (!out) continue;
      const { lang, ...rest } = out;
      return { intent: rest as Intent, lang: lang as Lang };
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) {
        console.error("Claude key rejected; using the built-in parser");
        return null;
      }
      console.error(`Claude parse failed on ${model}`, e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : (e as Error).message);
    }
  }
  return null;
}

const TranslationSchema = z.object({ display: z.string(), speech: z.string() });

function digits(s: string): string[] {
  return (s.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((d) => d.replace(/,/g, "")).sort();
}

/** Translate a finished reply into the owner's language. Falls back to Hindi if numbers change. */
export async function translateReply(said: Said, lang: Lang): Promise<Said | null> {
  if (!aiConfigured() || lang === "hi" || lang === "en") return null;
  try {
    const out = await structured(PRIMARY,
      "Translate a short reply from a shop assistant app into the requested Indian language, in that language's own script. Keep every number, ₹ amount, date and person or item name exactly as given (names may stay in Roman letters). Keep it short and natural for a shop owner. display and speech should be the same sentence.",
      `Language: ${LANG_NAMES[lang]}\nReply (Hinglish): ${said.display}`, TranslationSchema, "translation");
    if (!out) return null;
    const ok = JSON.stringify(digits(out.display)) === JSON.stringify(digits(said.display));
    if (!ok) {
      console.warn("translation changed a number; keeping Hindi", { from: said.display, to: out.display });
      return null;
    }
    return out;
  } catch (e) {
    console.error("translate failed", e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : (e as Error).message);
    return null;
  }
}

