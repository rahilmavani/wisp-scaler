# Real phone calls (Sarvam voice agents over Twilio)

Without these settings the app runs **demo calls**: the same call cards with a scripted conversation, marked "demo". To ring real phones you need two Sarvam voice agents (one for customers, one for suppliers) connected to Twilio.

## 1. Settings

```env
CALL_MODE=sarvam
PUBLIC_BASE_URL=https://<public https URL of this app>   # Sarvam posts call results here
SARVAM_AGENTS_API_KEY=...
SARVAM_ORG_ID=...
SARVAM_WORKSPACE_ID=...
SARVAM_CONNECTION_ID=...          # the Twilio connection in Sarvam
SARVAM_AGENT_PHONE=+1...          # the Twilio number calls come from
SARVAM_APP_ID=...                 # customer reminder agent
SARVAM_SUPPLIER_APP_ID=...        # supplier quote agent
CALL_WEBHOOK_SECRET=<any random string>
```

For local testing, expose the app with a tunnel (for example `ngrok http 3000`) and use that URL as `PUBLIC_BASE_URL`.

A Twilio trial account can only call verified numbers. Map names to verified phones so the demo rings your team:

```env
DEMO_CALL_PHONES=Ramesh Sharma=+9198xxxxxxxx,Sunita Rao=+9197xxxxxxxx,Agarwal Traders=+9199xxxxxxxx
DEMO_CUSTOMER_PHONE=+9198xxxxxxxx   # everyone else (customers)
DEMO_SUPPLIER_PHONE=+9197xxxxxxxx   # everyone else (suppliers)
```

The shop's records always keep the customer's own number.

## 2. Customer reminder agent

**Variables** (declare them on the agent): `customer_name`, `merchant_name`, `amount`, `days_overdue`, `payment_link`, `call_token`.

**Prompt:**

> You are calling on behalf of {{merchant_name}}, a small shop. You are speaking to {{customer_name}}, a regular customer who owes {{amount}} for {{days_overdue}} days. Speak in the customer's language (Hindi or Hinglish by default), politely and briefly, like the shop owner's helper. Remind them of the amount and ask when they can pay. If they want to pay now, call the `send_payment_link` tool and tell them what it returns. If they give a date, repeat it back. Never argue or threaten; if they dispute the amount, say the shop will check and call back. Keep the call under one minute.

**Tool** `send_payment_link`: `POST {PUBLIC_BASE_URL}/api/webhooks/sarvam/send-link` with body `{"call_token": "{{call_token}}"}`. The response's `message` is what the agent says.

**Variables to extract at the end:** `outcome` (one of `will_pay`, `already_paid`, `dispute`, `call_later`, `no_commitment`), `promised_date` (YYYY-MM-DD), `summary` (one sentence).

## 3. Supplier quote agent

**Variables:** `supplier_name`, `merchant_name`, `items_list`.

**Prompt:**

> You are calling {{supplier_name}}, a wholesale supplier, on behalf of {{merchant_name}}, a shop. Ask for their current rate for: {{items_list}}. Then ask when they can deliver and how many days of credit they give. Speak Hindi or Hinglish, politely and briefly. Do not place an order; say the shop will confirm. Repeat each price back to confirm it.

**Variables to extract:** `quote_text` (each item with its price per unit, e.g. "chawal 40, Fortune tel 148"), `delivery` (e.g. "kal subah"), `credit_days` (number), `summary`.

## 4. Webhook

Set the agent's end-of-call webhook to `{PUBLIC_BASE_URL}/api/webhooks/sarvam?token={CALL_WEBHOOK_SECRET}`. The app also passes it with every call it places. Results show up live on the call cards, the bill's history, the customer's page and Home ("Aaj kisko call karein").
