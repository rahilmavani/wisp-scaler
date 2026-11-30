import "server-only";
import { normalise } from "./lang";
import { findCustomers, findItem } from "./match";
import { suppliers } from "./suppliers";
import { blankIntent, type Intent, type Range, type WantItem } from "./intent";

/**
 * The built-in parser. It needs no API key and covers the everyday shop sentences in Hinglish,
 * Hindi (Devanagari) and English. With ANTHROPIC_API_KEY set, Claude parses instead and this is
 * the fallback.
 */

const YES = /^(haan|ha|haa|han|haanji|hanji|ji haan|ji|yes|yeah|yep|ok|okay|theek hai|thik hai|thik|theek|sahi hai|kar do|kardo|bhej do|likh do|de do|dedo|confirm|done|chalo|haan ji|haan kar do|haan bhej do|bilkul|sure|go ahead|order kar do|call karo|haan call karo)\b/;
const NO = /^(nahi|nahin|nai|na|no|nope|mat|mat karo|ruko|ruk jao|cancel|rehne do|chhodo|chodo|stop|wait)\b/;
const UNDO = /\b(galat hai|galat ho gaya|galat|undo|wapas lo|hata do|cancel karo pichla|pichla hatao)\b/;

const UNIT_WORDS: Record<string, string> = {
  kg: "kg", kgs: "kg", kilo: "kg", kilos: "kg", kila: "kg", kilogram: "kg",
  litre: "litre", liter: "litre", ltr: "litre", l: "litre", litres: "litre", liters: "litre",
  packet: "packet", packets: "packet", pkt: "packet", pack: "packet", paket: "packet",
  dabba: "packet", dabbe: "packet", dibba: "packet", dibbe: "packet", box: "packet", boxes: "packet",
  piece: "piece", pieces: "piece", pcs: "piece", pc: "piece", nag: "piece",
  gram: "g", grams: "g", gm: "g", g: "g", dozen: "dozen", darjan: "dozen", bori: "bag", bag: "bag",
};

function rangeFrom(t: string): Range | null {
  let m = t.match(/(?:pichhle|pichle|pichhla|last|past|previous)\s+(\d+)\s*(din|days?|mahine|mahina|months?|hafte|weeks?)/);
  if (m) {
    const n = Number(m[1]);
    if (/mahin|month/.test(m[2])) return { preset: "last_n_months", n };
    if (/haft|week/.test(m[2])) return { preset: "last_n_days", n: n * 7 };
    return { preset: "last_n_days", n };
  }
  m = t.match(/(\d+)\s*(mahine|months?)\s*(mein|me|main|se)?/);
  if (m) return { preset: "last_n_months", n: Number(m[1]) };
  m = t.match(/(\d+)\s*(din|days?)\s*(mein|me|main|se)?/);
  if (m && !/baaki|baki|purana|purane|zyada|jyada|more than|over/.test(t)) return { preset: "last_n_days", n: Number(m[1]) };
  if (/\b(aaj|today|abhi tak)\b/.test(t)) return { preset: "today", n: null };
  if (/\b(kal|yesterday)\b/.test(t)) return { preset: "yesterday", n: null };
  if (/(pichhle|pichle|last) (hafte|week)/.test(t)) return { preset: "last_week", n: null };
  if (/(is|iss|this) (hafte|week)|\bhafte\b|\bweek\b/.test(t)) return { preset: "this_week", n: null };
  if (/(pichhle|pichle|last) (mahine|month)/.test(t)) return { preset: "last_month", n: null };
  if (/(is|iss|this) (mahine|month)|\bmahine\b|\bmonth\b/.test(t)) return { preset: "this_month", n: null };
  return null;
}

function amountFrom(t: string, skip: number[] = []): number | null {
  const nums = [...t.matchAll(/\b(\d+(?:\.\d+)?)\b/g)].map((m) => Number(m[1])).filter((n) => !skip.includes(n));
  return nums.length ? nums[0] : null;
}

/** Split "2 kilo cheeni, ek Fortune tel aur 2 Parle-G" into items. */
export function parseItems(t: string): WantItem[] {
  const body = t
    .replace(/\b(ka|ki|ke)\s+bill\b.*$/, "")
    .replace(/\b(ke liye|keliye|ke lie|for)\b.*$/, "")
    .replace(/\b(chahiye|chaiye|mangwana hai|mangwao|mangao|order karna hai|rate pucho|rate batao|bhav pucho|ka bill banao|bill banao|bill bana do|bill)\b/g, " ");
  const parts = body.split(/\s*,\s*|\s+(?:aur|and|tatha|plus|&)\s+/).map((s) => s.trim()).filter(Boolean);
  const out: WantItem[] = [];
  for (const part of parts) {
    const toks = part.split(/\s+/);
    let qty: number | null = null;
    let unit: string | null = null;
    const rest: string[] = [];
    for (const tok of toks) {
      if (qty == null && /^\d+(\.\d+)?$/.test(tok)) { qty = Number(tok); continue; }
      if (UNIT_WORDS[tok] && !unit) { unit = UNIT_WORDS[tok]; continue; }
      rest.push(tok);
    }
    if (!rest.length) continue;
    const item = findItem(rest.join(" "));
    if (!item) {
      if (qty != null) out.push({ name: rest.join(" "), qty, unit });
      continue;
    }
    let q = qty ?? 1;
    if (unit === "g" && item.unit === "kg") { q = q / 1000; unit = "kg"; }
    if (unit === "dozen") { q = q * 12; unit = item.unit; }
    out.push({ name: item.name, qty: q, unit: unit ?? item.unit });
  }
  return out;
}

const DAYS: Record<string, number> = {
  ravivar: 0, sunday: 0, somvar: 1, monday: 1, mangalvar: 2, tuesday: 2, budhvar: 3, wednesday: 3,
  guruvar: 4, thursday: 4, shukravar: 5, friday: 5, shanivar: 6, saturday: 6,
};

export function ruleParse(raw: string): Intent {
  const t = normalise(raw);
  if (!t) return blankIntent("unclear");
  const words = t.split(/\s+/);

  if (UNDO.test(t) && words.length <= 6) return blankIntent("undo");
  if (/\b(approve|manzoor|ijazat|allow kar|haan de do)\b/.test(t)) return blankIntent("approve");
  if (/\b(reject|mana kar|mat do|deny)\b/.test(t)) return blankIntent("reject");
  if (YES.test(t) && words.length <= 5 && !/\d/.test(t)) return blankIntent("yes");
  if (NO.test(t)) {
    // "nahi, 430" is a correction, not a cancel.
    const n = amountFrom(t);
    if (n != null) return { ...blankIntent("yes"), amount: n };
    if (words.length <= 4) return blankIntent("no");
  }

  const cust = findCustomers(raw);
  const custName = cust.matches.length ? (cust.matches.length === 1 ? cust.matches[0].name : cust.query ?? cust.matches[0].name) : null;
  const firstToken = cust.matches.length > 1 ? cust.matches[0].name.split(" ")[0] : custName;
  const sup = suppliers().find((s) => t.includes(normalise(s.name.split(" ")[0])));
  const multiple = (t.match(/\b(aur|and|phir|then)\b.*\b(udhaar|udhar|bill|call|limit|yaad)\b/) && /\b(udhaar|udhar|bill|call|limit|yaad)\b.*\b(aur|and|phir|then)\b/.test(t)) ? true : false;

  const base = (kind: Intent["kind"], extra: Partial<Intent> = {}): Intent => ({ ...blankIntent(kind), customer: firstToken, multiple, ...extra });

  if (/\b(kya kar sakte|kya kar sakta|help|madad|kaise use|what can you)\b/.test(t)) return blankIntent("help");

  // Supplier: match the best rate.
  if (sup && /\b(match|barabar|kam karo|rate kam|same rate)\b/.test(t)) return { ...blankIntent("supplier_match"), supplier: sup.name };
  if (/\b(order kar do|order karo|order de do|order place)\b/.test(t) && !custName) return blankIntent("order_best");

  // Reminders to everyone who owes.
  if (/\b(yaad dila|yad dila|remind|reminder|call karo|call kar do|phone karo|phone kar do|call lagao)\b/.test(t) && /\b(sab|sabko|sabhi|jinka|jin ka|jinke|everyone|everybody|all|baaki walon|baki walo)\b/.test(t)) {
    const m = t.match(/(\d+)\s*(din|days?)/);
    return { ...blankIntent("remind_dues"), min_days: m ? Number(m[1]) : 15, multiple };
  }
  if (custName && /\b(call|phone|yaad dila|remind)\b/.test(t)) return base("call_customer");

  // Credit limit.
  if (custName && /\b(limit|seema)\b/.test(t)) return base("set_limit", { amount: amountFrom(t) });

  // Recurring dues.
  if (custName && /\b(har mahine|har mahina|monthly|every month|har hafte|weekly|every week|mahina|har month)\b/.test(t)) {
    const weekly = /\b(har hafte|weekly|every week)\b/.test(t);
    const dm = t.match(/(\d+)\s*(tareekh|tarikh|tarik|date|th|st|nd|rd)\b/);
    const dayName = words.find((w) => DAYS[w] !== undefined);
    const amount = amountFrom(t, dm ? [Number(dm[1])] : []);
    return base("set_recurring", {
      amount, frequency: weekly ? "weekly" : "monthly",
      day: weekly ? (dayName ? DAYS[dayName] : 1) : dm ? Number(dm[1]) : 1,
    });
  }

  // Udhaar (credit given).
  if (custName && /\b(udhaar|udhar|udhari|credit|khaate|khata|likho|likh do|likh lo|baaki likho|on credit|to (his|her|their) account|add)\b/.test(t) && amountFrom(t) != null && !/\b(kitna|kitni|kya)\b/.test(t)) {
    return base("add_udhaar", { amount: amountFrom(t) });
  }

  // Payment received.
  if (custName && /\b(diye|de diye|dediye|di|de gaya|de gayi|jama|paid|pay kiya|payment|mile|mil gaye|aaye|chuka|wapas|gave|received|got)\b/.test(t) && amountFrom(t) != null && !/\b(kitna|kitni|how much)\b/.test(t)) {
    return base("record_payment", { amount: amountFrom(t), method: /\b(cash|nakad|nagad)\b/.test(t) ? "cash" : "upi" });
  }

  // Item price.
  if (/\b(rate|price|daam|bhav)\b/.test(t) && /\b(hai|rakho|karo|set)\b/.test(t) && !custName) {
    const item = findItem(t.replace(/\b(ka|ki|ke|rate|price|daam|bhav|hai|rakho|karo|set|\d+)\b/g, " "));
    if (item && amountFrom(t) != null) return { ...blankIntent("set_price"), items: [{ name: item.name, qty: 1, unit: item.unit }], amount: amountFrom(t) };
  }

  // New customer.
  if (/\b(naya customer|new customer|customer add|add customer|customer jodo)\b/.test(t)) {
    const phone = raw.replace(/\s/g, "").match(/(\+?91)?[6-9]\d{9}/)?.[0] ?? null;
    const name = raw.replace(/naya customer|new customer|customer add|add customer|customer jodo|banao|add karo|jodo|ka number|number|phone|[+\d]/gi, " ").replace(/\s+/g, " ").trim();
    return { ...blankIntent("add_customer"), customer: name || null, phone };
  }

  // Questions come before items, so "3 mahine mein kitna diya" is never read as an item.
  if (custName && /\b(kitna baaki|kitna baki|baaki|baki|udhaar kitna|kitna dena|due|owes|owe|pending|balance)\b/.test(t)) return base("customer_due");
  if (custName && /\b(kitna diya|kitne diye|diya|diye|hisaab|hisab|summary|payments|kitna aaya|kaisa|how much|paid)\b/.test(t) && /\b(kitna|kitne|kitni|hisaab|hisab|summary|how much|kaisa|\?)\b|\?/.test(raw + " " + t)) {
    return base("customer_summary", { range: rangeFrom(t) ?? { preset: "last_n_days", n: 30 } });
  }
  if (!custName && /\b(kaun|kiska|kiske|kisne|kis ka|list|sab|who|all)\b.*\b(baaki|baki|pending|udhaar|udhar|nahi diya|owes|owe|dues)\b|\b(baaki|baki|udhaar|udhar) (list|wale|walon)\b|\bwho owes\b/.test(t)) {
    const m = t.match(/(\d+)\s*(din|days?)/);
    return { ...blankIntent("list_dues"), min_days: m ? Number(m[1]) : null };
  }
  if (/\b(kitna aaya|kitni sale|kitna hua|kitna kamaya|kamaai|kamai|sale|sales|collection|kaisa gaya|kaisa raha|total|business|dhandha|bikri|how much did|how much have|did we make|we made|earn|earned|revenue|collected|takings)\b/.test(t)) {
    return { ...blankIntent("sales"), range: rangeFrom(t) ?? { preset: "today", n: null } };
  }
  // Items: a bill for a customer, or a supplier order when nobody is named.
  const items = parseItems(t);
  if (items.length) {
    const billWords = /\b(bill|ke liye|keliye|for|ka hisaab banao)\b/.test(t);
    if (custName && billWords) return base("create_bill", { items, send_via: /\bemail|mail\b/.test(t) ? "email" : "whatsapp" });
    if (/\b(chahiye|chaiye|mangwana|mangwao|mangao|order|rate|rates|bhav|stock|need|want|buy)\b/.test(t) && !custName) return { ...blankIntent("supplier_quotes"), items };
    if (custName) return base("create_bill", { items, send_via: "whatsapp" });
    if (billWords) return { ...blankIntent("create_bill"), items };
  }

  if (custName && words.length <= 3) return base("customer_summary", { range: { preset: "last_n_days", n: 30 } });
  if (/\b(weather|mausam|cricket|movie|song|gaana|joke|news|politics|neta)\b/.test(t)) return blankIntent("off_topic");
  return blankIntent("unclear");
}
