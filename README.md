# Hisaab Bolo

**A voice helper for small shop owners in India.** The owner speaks in Hindi, Hinglish, English or their own language, and Hisaab Bolo does the work: makes bills with a UPI QR, writes udhaar (credit) with limit checks, calls customers to collect money, calls suppliers to find the best rate, and answers "aaj kitna aaya?" out loud.

Speech-to-text is done by **[Wispr Flow](https://wisprflow.ai)**. Tap the mic, speak through Flow, and the app acts on what Flow types.

Built for *India Runs on Voice* (Scaler × Wispr Flow), Small business track.

## Run it

```bash
docker compose up --build
```

Open **http://localhost:3000**. No keys and no `.env` are needed. Demo data loads on first start.

| Login | PIN | Can do |
|---|---|---|
| Mahesh Gupta (owner) | `1234` | Everything |
| Raju (staff) | `1111` | Bills, udhaar, payments, look up dues |
| Meena (staff) | `2222` | Same as Raju |

Without Docker: `npm install && npm run dev` (Node 22.13+ or 24; uses the built-in `node:sqlite`).

## How to talk to it

1. Install Wispr Flow (desktop app on a laptop, Flow keyboard on a phone).
2. In the app, tap the green **mic** button (bottom right). It pulses with your voice.
3. Hold Flow's key and speak. Flow types the sentence into the app's hidden voice field; the app never shows the text, it just answers.
4. The reply is spoken and shown as a card. Anything that saves, sends or calls waits for **"haan"** (or a tap on Haan).

No Wispr Flow? Tap the mic and then **"type karo"**, or the keyboard icon in the reply sheet.

Try these:

| Say | What happens |
|---|---|
| `2 kilo cheeni, ek Fortune tel, do Parle-G, Verma ji ke liye` | Bill with UPI QR → "WhatsApp pe bhej du?" → opens WhatsApp with the bill |
| `Ramesh ko 340 udhaar likho` | "Kaunsa Ramesh? Sharma ya Patel?" → "Sharma" → "limit ₹1,500 hai, total ₹1,590 ho jayega. Phir bhi likhu?" |
| `Sunita ka har mahine 1 tareekh ko 800` | Recurring due: bill goes out 3 days early, one reminder after grace days |
| `Jinka 15 din se zyada baaki hai, sabko yaad dila do` | Lists who owes, then AI reminder calls with live transcript and promises ("Friday ko dunga") |
| `20 kilo chawal, 10 litre tel chahiye` | Calls all 3 suppliers at once, compares price, delivery and credit days, says where each item is cheapest |
| `Agarwal ko match karne bolo` | Calls the regular supplier to match the best rate |
| `Aaj kitna aaya?` / `Is hafte kaisa gaya?` | Spoken answer + numbers + chart |
| `Sunita ne 3 mahine mein kitna diya?` | Customer summary and what they still owe |
| `Sunita ne saade teen sau diye` → `nahi, 400` | Payment, corrected by voice before saving |
| `galat hai` | Undo the last action (within 10 seconds) |
| `रमेश पटेल को 250 उधार लिखो` | Devanagari works too |

## Features

**Voice (the main way in)**
- Floating mic on every screen; Wispr Flow does speech-to-text; replies are spoken (Sarvam Bulbul voices, or the browser's voice).
- Hindi, Hinglish, English, Devanagari; with an AI key also Gujarati, Marathi, Kannada, Tamil and more, answered in the same language.
- Spoken numbers: "dedh sau", "saade teen sau", "paanch sau bees", "two-fifty".
- Loose name matching ("Rames" → Ramesh); asks "kaunsa?" when two customers match. Unknown item → asks its price once.

**Guardrails** (from feedback in our shop tests)
- One action per sentence; answers only what was asked; stays on shop work ("Main sirf dukaan ke hisaab mein madad kar sakta hoon").
- Every write reads the name and amount back and waits for "haan". "Nahi, 430" corrects the amount.
- Numbers in replies come from the shop's data, never from the model. Translations are checked so no number changes.
- Undo for 10 seconds. Owner rules: staff udhaar limit, calling hours, do-not-call customers.

**Shop screens**
- **Home:** today / week / month collection, 7/30/90-day chart, busiest hours, alerts (slow day, regulars who stopped coming, promises due today), who to call today, dues, staff summary, latest payments with labels.
- **Customers:** search by name or phone, profile with payment habit ("₹130 roz, around 8:30 am"), badges, 6-month chart, udhaar khata with who wrote each entry, bills, calls, credit limit, recurring dues, edit, merge duplicates.
- **Bills:** voice or form, GST number for B2B, UPI QR + pay link, WhatsApp / email, reminders, AI call, mark paid, cancel, history. Turns **Paid** live when the customer pays.
- **Suppliers:** what the shop owes each supplier, past orders, live rate comparison, order on best rates (WhatsApp to each supplier).
- **Staff accounts:** owner and staff logins. Staff can bill and record udhaar/payments; udhaar above the staff limit or past a customer's limit needs the owner's approval (owner answers by voice or a tap).
- **Customer pay page** (`/pay/...`): bill, QR, "pay with UPI app".

## What needs a key (all optional)

| Feature | Key | Without the key |
|---|---|---|
| AI understanding (Claude Haiku 5.5, Sonnet 5.5 retry) | `ANTHROPIC_API_KEY` | Built-in parser for Hindi/Hinglish/English ("basic mode") |
| Indian-language voices | `SARVAM_API_KEY` | Browser voice |
| Real phone calls to customers and suppliers | `CALL_MODE=sarvam` + Sarvam agent keys ([docs/CALLS.md](docs/CALLS.md)) | Demo calls shown on screen, marked "demo" |
| Email bills | `RESEND_API_KEY` | WhatsApp only |

Copy `.env.example` to `.env` and fill in what you have. The **More** tab shows what is on.

## How it's built

- **Next.js 16** (App Router, TypeScript, Tailwind) for the app and its API, in one container.
- **SQLite** (`node:sqlite`) holds the shop: customers, udhaar ledger, bills, payments, recurring dues, calls, supplier quotes and orders, approvals. Money is integer paise; times are shown in IST.
- **Voice pipeline:** Wispr Flow (speech → text) → intent (Claude with a strict JSON schema, or the built-in parser) → permission check → confirm → action → reply from templates filled with real numbers → Sarvam / browser text-to-speech.
- **Calls:** Sarvam voice agents over Twilio; outcomes arrive on `/api/webhooks/sarvam`. Supplier quotes are read from the call and compared item by item.
- **Live updates:** server-sent events (`/api/events`) refresh every open screen when a bill is paid or a call progresses.
- **Background jobs** run on normal traffic (at most once a minute) or via `POST /api/jobs/tick`: recurring bills 3 days ahead, overdue after grace days with one reminder.
- **Demo clock** (More → Demo controls) moves the shop's date ahead to show recurring and overdue behaviour.

```
src/
  app/(app)/        Home, Customers, Bills, Suppliers, More (phone layout)
  app/api/          agent, bills, customers, calls, quotes, approvals, events, tts, webhooks, pay
  components/       assistant (mic + Wispr Flow field + reply sheet), answer cards, calls, quotes, charts
  lib/agent.ts      one sentence → one confirmed action, with guardrails, approvals and undo
  lib/parse.ts      built-in parser (no key); lib/ai.ts: Claude parser and checked translation
  lib/lang.ts       script detection, Devanagari → Roman, spoken numbers
  lib/suppliers.ts  parallel supplier calls and rate comparison
  lib/calls.ts      reminder calls (Sarvam or demo)
```
