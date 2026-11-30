/**
 * Everything the assistant says, in short sentences. Hindi has two forms: Roman Hinglish for the
 * screen and Devanagari for the voice (text-to-speech reads it far better). Numbers are filled in
 * from the shop's data, never written by a model.
 */

type V = Record<string, string | number>;
type T = { hi: [string, string]; en: string };

const T: Record<string, T> = {
  bill_ready: { hi: ["{name} ka bill {total}. WhatsApp pe bhej du?", "{name} का बिल {total}. WhatsApp पे भेज दूँ?"], en: "Bill for {name} is {total}. Send it on WhatsApp?" },
  bill_ready_email: { hi: ["{name} ka bill {total}. Email pe bhej du?", "{name} का बिल {total}. Email पे भेज दूँ?"], en: "Bill for {name} is {total}. Email it?" },
  bill_ready_walkin: { hi: ["Bill {total} ka hai. Bana du? QR se pay ho jayega.", "बिल {total} का है. बना दूँ? QR से pay हो जाएगा."], en: "The bill is {total}. Make it? They can pay with the QR." },
  bill_sent: { hi: ["Bill bana diya aur WhatsApp khul raha hai.", "बिल बना दिया और WhatsApp खुल रहा है."], en: "Bill made, opening WhatsApp." },
  bill_emailed: { hi: ["Bill bana ke email kar diya.", "बिल बना के email कर दिया."], en: "Bill made and emailed." },
  bill_made: { hi: ["Bill bana diya. QR dikh raha hai.", "बिल बना दिया. QR दिख रहा है."], en: "Bill made. Show them the QR." },
  ask_price: { hi: ["{item} ka rate kya hai?", "{item} का rate क्या है?"], en: "What's the price of {item}?" },
  which_customer: { hi: ["Kaunsa {first}? {options}?", "कौन सा {first}? {options}?"], en: "Which {first}? {options}?" },
  customer_not_found: { hi: ["{name} naam ka customer nahi mila. Naya customer banau?", "{name} नाम का customer नहीं मिला. नया customer बनाऊँ?"], en: "No customer called {name}. Add them as new?" },
  need_customer: { hi: ["Kis customer ka? Naam boliye.", "किस customer का? नाम बोलिए."], en: "For which customer? Say the name." },
  need_amount: { hi: ["Kitne rupaye? Amount boliye.", "कितने रुपये? Amount बोलिए."], en: "How much? Say the amount." },
  udhaar_confirm: { hi: ["{name} ke khaate mein {amount} likhu? Total {total} ho jayega.", "{name} के खाते में {amount} लिखूँ? Total {total} हो जाएगा."], en: "Add {amount} to {name}'s account? Total will be {total}." },
  udhaar_limit: { hi: ["{name} ka limit {limit} hai, total {total} ho jayega. Phir bhi likhu?", "{name} का limit {limit} है, total {total} हो जाएगा. फिर भी लिखूँ?"], en: "{name}'s limit is {limit}; the total will be {total}. Add it anyway?" },
  udhaar_done: { hi: ["Likh diya. {name} ka total ab {total}.", "लिख दिया. {name} का total अब {total}."], en: "Done. {name} now owes {total}." },
  udhaar_needs_owner: { hi: ["Yeh {reason}. Owner se approval maangu?", "यह {reason}. Owner से approval माँगूँ?"], en: "This {reason}. Ask the owner to approve?" },
  approval_sent: { hi: ["Owner ko approval ke liye bhej diya. Haan hote hi likh jayega.", "Owner को approval के लिए भेज दिया. हाँ होते ही लिख जाएगा."], en: "Sent to the owner for approval. It'll be added once approved." },
  payment_confirm: { hi: ["{name} se {amount} mile, likhu?", "{name} से {amount} मिले, लिखूँ?"], en: "Record {amount} received from {name}?" },
  payment_done: { hi: ["Likh liya. {name} ka baaki ab {due}.", "लिख लिया. {name} का बाकी अब {due}."], en: "Recorded. {name} now owes {due}." },
  limit_confirm: { hi: ["{name} ka udhaar limit {amount} rakhu?", "{name} का उधार limit {amount} रखूँ?"], en: "Set {name}'s credit limit to {amount}?" },
  limit_done: { hi: ["{name} ka limit {amount} set ho gaya.", "{name} का limit {amount} set हो गया."], en: "{name}'s limit is now {amount}." },
  recurring_confirm_m: { hi: ["{name} ka har mahine {day} tareekh ko {amount}, set karu?", "{name} का हर महीने {day} तारीख को {amount}, set करूँ?"], en: "Set {amount} for {name} on day {day} of every month?" },
  recurring_confirm_w: { hi: ["{name} ka har {weekday} ko {amount}, set karu?", "{name} का हर {weekday} को {amount}, set करूँ?"], en: "Set {amount} for {name} every {weekday}?" },
  recurring_done: { hi: ["Set ho gaya. Har due se 3 din pehle bill apne aap jayega.", "Set हो गया. हर due से 3 दिन पहले बिल अपने आप जाएगा."], en: "Done. A bill goes out 3 days before each due date." },
  remind_confirm: { hi: ["{names}. Total {total}. Call karu?", "{names}. Total {total}. Call करूँ?"], en: "{names}. Total {total}. Shall I call them?" },
  remind_none: { hi: ["{days} din se purana baaki kisi ka nahi hai.", "{days} दिन से पुराना बाकी किसी का नहीं है."], en: "Nobody has dues older than {days} days." },
  calls_started: { hi: ["Call lag rahe hain. Neeche dekhiye.", "Call लग रहे हैं. नीचे देखिए."], en: "Calling now. Watch below." },
  call_confirm: { hi: ["{name} ko {amount} ke liye call karu?", "{name} को {amount} के लिए call करूँ?"], en: "Call {name} about {amount}?" },
  call_no_due: { hi: ["{name} ka kuch baaki nahi hai.", "{name} का कुछ बाकी नहीं है."], en: "{name} doesn't owe anything." },
  call_hours: { hi: ["Abhi call ka time nahi hai. Calls {start} se {end} baje tak jaate hain.", "अभी call का time नहीं है. Calls {start} से {end} बजे तक जाते हैं."], en: "It's outside calling hours ({start} to {end})." },
  do_not_call: { hi: ["{name} ko call na karne ka setting hai.", "{name} को call ना करने की setting है."], en: "{name} is marked do-not-call." },
  quotes_confirm: { hi: ["{count} suppliers ko call karke rate puchu? {items}.", "{count} suppliers को call करके rate पूछूँ? {items}."], en: "Call {count} suppliers for rates? {items}." },
  quotes_started: { hi: ["Suppliers ko call kar raha hoon. Rate aate hi bataunga.", "Suppliers को call कर रहा हूँ. Rate आते ही बताऊँगा."], en: "Calling suppliers. I'll tell you when the rates are in." },
  quotes_result: { hi: ["{lines}. {savings} Order kar du?", "{lines}. {savings} Order कर दूँ?"], en: "{lines}. {savings} Place the order?" },
  quotes_savings: { hi: ["Sab {regular} se lete to {amount} zyada lagte.", "सब {regular} से लेते तो {amount} ज़्यादा लगते."], en: "That saves {amount} compared with buying everything from {regular}." },
  quotes_nosavings: { hi: ["{regular} hi sabse sasta hai.", "{regular} ही सबसे सस्ता है."], en: "{regular} is already the cheapest." },
  item_tie: { hi: ["{item} ka rate {other} jaisa hi, par {supplier} jaldi deliver karega", "{item} का rate {other} जैसा ही, पर {supplier} जल्दी deliver करेगा"], en: "{item} costs the same at {other}, but {supplier} delivers sooner" },
  item_cheapest: { hi: ["{item} {supplier} se sasta", "{item} {supplier} से सस्ता"], en: "{item} is cheapest at {supplier}" },
  match_confirm: { hi: ["{supplier} ko call karke best rate match karne bolu?", "{supplier} को call करके best rate match करने बोलूँ?"], en: "Call {supplier} and ask them to match the best rate?" },
  match_started: { hi: ["{supplier} ko call kar raha hoon.", "{supplier} को call कर रहा हूँ."], en: "Calling {supplier}." },
  no_quotes: { hi: ["Pehle rates mangwaiye, jaise: '20 kilo chawal chahiye'.", "पहले rates मँगवाइए, जैसे: '20 किलो चावल चाहिए'."], en: "Ask for rates first, like: 'need 20 kg rice'." },
  order_confirm: { hi: ["{plan}. Total {total}. Order bhej du?", "{plan}. Total {total}. Order भेज दूँ?"], en: "{plan}. Total {total}. Send the order?" },
  order_done: { hi: ["Order likh liya. Supplier ko WhatsApp pe bhej dijiye.", "Order लिख लिया. Supplier को WhatsApp पे भेज दीजिए."], en: "Order saved. Send it to the supplier on WhatsApp." },
  sales: { hi: ["{label} {total} aaye, {count} payments.", "{label} {total} आए, {count} payments."], en: "{label}: {total} from {count} payments." },
  sales_none: { hi: ["{label} koi payment nahi aaya.", "{label} कोई payment नहीं आया."], en: "{label}: no payments." },
  cust_summary: { hi: ["{name} ne {label} {total} diye, {count} payments.", "{name} ने {label} {total} दिए, {count} payments."], en: "{label}: {name} paid {total} in {count} payments." },
  cust_summary_none: { hi: ["{name} ne {label} koi payment nahi kiya.", "{name} ने {label} कोई payment नहीं किया."], en: "{name} made no payments {label}." },
  cust_due: { hi: ["{name} ka {due} baaki hai, {days} din se.", "{name} का {due} बाकी है, {days} दिन से."], en: "{name} owes {due}, for {days} days." },
  cust_due_none: { hi: ["{name} ka kuch baaki nahi hai.", "{name} का कुछ बाकी नहीं है."], en: "{name} doesn't owe anything." },
  dues_list: { hi: ["{count} logon ka total {total} baaki hai. Sabse purana {name}, {days} din.", "{count} लोगों का total {total} बाकी है. सबसे पुराना {name}, {days} दिन."], en: "{count} people owe {total} in all. Oldest: {name}, {days} days." },
  dues_none: { hi: ["Kisi ka kuch baaki nahi hai.", "किसी का कुछ बाकी नहीं है."], en: "Nobody owes anything." },
  add_customer_confirm: { hi: ["{name} ko naya customer banau?", "{name} को नया customer बनाऊँ?"], en: "Add {name} as a new customer?" },
  add_customer_done: { hi: ["{name} add ho gaye.", "{name} add हो गए."], en: "{name} added." },
  price_confirm: { hi: ["{item} ka rate {amount} rakhu?", "{item} का rate {amount} रखूँ?"], en: "Set the price of {item} to {amount}?" },
  price_done: { hi: ["{item} ka rate {amount} ho gaya.", "{item} का rate {amount} हो गया."], en: "{item} is now {amount}." },
  approved: { hi: ["Approve kar diya. {what}", "Approve कर दिया. {what}"], en: "Approved. {what}" },
  rejected: { hi: ["Mana kar diya.", "मना कर दिया."], en: "Declined." },
  no_approvals: { hi: ["Koi approval pending nahi hai.", "कोई approval pending नहीं है."], en: "Nothing waiting for approval." },
  cancelled: { hi: ["Theek hai, cancel kar diya.", "ठीक है, cancel कर दिया."], en: "Okay, cancelled." },
  undone: { hi: ["Pichla kaam wapas le liya.", "पिछला काम वापस ले लिया."], en: "Undone." },
  undo_none: { hi: ["Wapas lene ke liye kuch nahi hai. Undo 10 second ke andar hota hai.", "वापस लेने के लिए कुछ नहीं है. Undo 10 second के अंदर होता है."], en: "Nothing to undo. Undo works within 10 seconds." },
  undo_cant: { hi: ["Call ya order wapas nahi ho sakta.", "Call या order वापस नहीं हो सकता."], en: "Calls and orders can't be undone." },
  nothing_pending: { hi: ["Kis cheez ke liye? Phir se boliye.", "किस चीज़ के लिए? फिर से बोलिए."], en: "Yes to what? Please say it again." },
  staff_denied: { hi: ["Yeh sirf owner kar sakte hain.", "यह सिर्फ owner कर सकते हैं."], en: "Only the owner can do that." },
  off_topic: { hi: ["Main sirf dukaan ke hisaab mein madad kar sakta hoon.", "मैं सिर्फ दुकान के हिसाब में मदद कर सकता हूँ."], en: "I can only help with the shop's accounts." },
  unclear: { hi: ["Samjha nahi. Aise bol sakte ho: 'Ramesh ko 200 udhaar'.", "समझा नहीं. ऐसे बोल सकते हो: 'Ramesh को 200 उधार'."], en: "Sorry, I didn't get that. Try: 'Add 200 credit for Ramesh'." },
  noise: { hi: ["Thoda phir se bolna, shor zyada hai.", "थोड़ा फिर से बोलना, शोर ज़्यादा है."], en: "Please say that again, it was noisy." },
  help: { hi: ["Bill, udhaar, payment, reminder call aur supplier rate, sab bol ke kar sakte ho.", "बिल, उधार, payment, reminder call और supplier rate, सब बोल के कर सकते हो."], en: "You can do bills, credit, payments, reminder calls and supplier rates, all by speaking." },
  one_at_a_time: { hi: ["Ek baar mein ek kaam. Pehle yeh:", "एक बार में एक काम. पहले यह:"], en: "One thing at a time. First this:" },
  updated_amount: { hi: ["Theek hai, {amount}.", "ठीक है, {amount}."], en: "Okay, {amount}." },
};

const LABELS_HI: Record<string, [string, string]> = {
  today: ["Aaj", "आज"], yesterday: ["Kal", "कल"], this_week: ["Is hafte", "इस हफ्ते"], last_week: ["Pichhle hafte", "पिछले हफ्ते"],
  this_month: ["Is mahine", "इस महीने"], last_month: ["Pichhle mahine", "पिछले महीने"],
};
const LABELS_EN: Record<string, string> = { today: "Today", yesterday: "Yesterday", this_week: "This week", last_week: "Last week", this_month: "This month", last_month: "Last month" };

export function rangeLabel(preset: string, n: number | null, lang: "hi" | "en"): { display: string; speech: string } {
  if (preset === "last_n_days") return lang === "en" ? { display: `Last ${n} days`, speech: `Last ${n} days` } : { display: `Last ${n} days`, speech: `पिछले ${n} दिन` };
  if (preset === "last_n_months") return lang === "en" ? { display: `Last ${n} months`, speech: `Last ${n} months` } : { display: `Last ${n} months`, speech: `पिछले ${n} महीने` };
  if (lang === "en") return { display: LABELS_EN[preset] ?? preset, speech: LABELS_EN[preset] ?? preset };
  const [, s] = LABELS_HI[preset] ?? [preset, preset];
  return { display: LABELS_EN[preset] ?? preset, speech: s };
}

const WEEKDAYS_HI: [string, string][] = [["Ravivar", "रविवार"], ["Somvar", "सोमवार"], ["Mangalvar", "मंगलवार"], ["Budhvar", "बुधवार"], ["Guruvar", "गुरुवार"], ["Shukravar", "शुक्रवार"], ["Shanivar", "शनिवार"]];
const WEEKDAYS_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export function weekday(d: number, lang: "hi" | "en"): { display: string; speech: string } {
  return lang === "en" ? { display: WEEKDAYS_EN[d], speech: WEEKDAYS_EN[d] } : { display: WEEKDAYS_EN[d], speech: WEEKDAYS_HI[d][1] };
}

function fill(s: string, v: V): string {
  return s.replace(/\{(\w+)\}/g, (_, k) => (v[k] !== undefined ? String(v[k]) : `{${k}}`));
}

export interface Said { display: string; speech: string }

/** `v` may hold plain values, or {display, speech} pairs for parts that differ by script. */
export function say(key: string, lang: "hi" | "en", v: Record<string, string | number | Said> = {}): Said {
  const t = T[key];
  if (!t) return { display: key, speech: key };
  const dv: V = {}, sv: V = {};
  for (const [k, val] of Object.entries(v)) {
    if (typeof val === "object") { dv[k] = val.display; sv[k] = val.speech; }
    else { dv[k] = val; sv[k] = val; }
  }
  const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
  if (lang === "en") return { display: cap(fill(t.en, dv)), speech: fill(t.en, sv) };
  // The screen is always English; only the spoken reply follows the owner's language.
  return { display: cap(fill(t.en, dv)), speech: fill(t.hi[1], sv) };
}

export function join(...parts: Said[]): Said {
  return { display: parts.map((p) => p.display).join(" "), speech: parts.map((p) => p.speech).join(" ") };
}
