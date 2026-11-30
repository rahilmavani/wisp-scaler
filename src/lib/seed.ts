import type { DatabaseSync } from "node:sqlite";
import { DAY, HOUR, istDay, istDayStart, istParts } from "./time";

/**
 * Demo data for "Gupta General Store": 40 customers, 90 days of UPI and cash payments, a few people
 * with udhaar (credit) pending, bills in every state, a monthly recurring customer, three suppliers,
 * past supplier orders and one earlier reminder call. Deterministic: the same seed every time.
 */

function rng(seedValue: number) {
  let a = seedValue >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const ITEMS: { name: string; aliases: string; unit: string; price: number; cost: number }[] = [
  { name: "Cheeni", aliases: "chini,sugar,shakkar,चीनी,शक्कर", unit: "kg", price: 45, cost: 40 },
  { name: "Fortune tel", aliases: "fortune,tel,oil,cooking oil,fortune oil,तेल,फॉर्च्यून", unit: "litre", price: 165, cost: 150 },
  { name: "Parle-G", aliases: "parle,parle g,parleg,पारले,पारले जी", unit: "packet", price: 10, cost: 8.5 },
  { name: "Maggi", aliases: "maggie,noodles,मैगी", unit: "packet", price: 14, cost: 12 },
  { name: "Chawal", aliases: "chaawal,rice,basmati,चावल", unit: "kg", price: 48, cost: 42 },
  { name: "Atta", aliases: "aata,flour,gehu,wheat flour,आटा", unit: "kg", price: 42, cost: 36 },
  { name: "Toor dal", aliases: "dal,daal,arhar,toor,tuvar,दाल,तूर", unit: "kg", price: 140, cost: 124 },
  { name: "Doodh", aliases: "milk,dudh,amul,दूध", unit: "packet", price: 33, cost: 30 },
  { name: "Bread", aliases: "pav,ब्रेड", unit: "packet", price: 45, cost: 38 },
  { name: "Anda", aliases: "ande,egg,eggs,अंडा,अंडे", unit: "piece", price: 7, cost: 5.8 },
  { name: "Chai patti", aliases: "chai,tea,tea leaves,patti,चाय,चायपत्ती", unit: "packet", price: 120, cost: 104 },
  { name: "Namak", aliases: "salt,नमक", unit: "kg", price: 25, cost: 20 },
  { name: "Sabun", aliases: "soap,saabun,साबुन", unit: "piece", price: 40, cost: 33 },
  { name: "Surf", aliases: "detergent,washing powder,surf excel,सर्फ", unit: "kg", price: 120, cost: 102 },
  { name: "Haldi", aliases: "turmeric,हल्दी", unit: "packet", price: 35, cost: 28 },
  { name: "Lal mirch", aliases: "mirchi,chilli,mirch,chilli powder,मिर्च", unit: "packet", price: 40, cost: 32 },
  { name: "Besan", aliases: "gram flour,बेसन", unit: "kg", price: 90, cost: 78 },
  { name: "Poha", aliases: "pohe,पोहा", unit: "kg", price: 60, cost: 50 },
  { name: "Good Day", aliases: "biscuit,biscuits,good day,गुड डे,बिस्कुट", unit: "packet", price: 30, cost: 25 },
  { name: "Maachis", aliases: "matchbox,match,machis,माचिस", unit: "packet", price: 10, cost: 8 },
];

type Kind = "daily" | "weekly" | "occasional" | "business" | "quiet";
interface CustomerSeed { name: string; kind: Kind; base: number; hour: number; email?: string }

const CUSTOMERS: CustomerSeed[] = [
  { name: "Ramesh Sharma", kind: "daily", base: 120, hour: 8 },
  { name: "Ramesh Patel", kind: "weekly", base: 650, hour: 18 },
  { name: "Sunita Rao", kind: "weekly", base: 900, hour: 11 },
  { name: "Anil Verma", kind: "daily", base: 100, hour: 8.5 },
  { name: "Kavita Joshi", kind: "weekly", base: 1100, hour: 17, email: "kavita.joshi@example.com" },
  { name: "Hotel Shree Krishna", kind: "business", base: 6200, hour: 12, email: "accounts@shreekrishna.example.com" },
  { name: "Imran Shaikh", kind: "quiet", base: 90, hour: 7.5 },
  { name: "Pooja Iyer", kind: "daily", base: 80, hour: 9 },
  { name: "Suresh Yadav", kind: "weekly", base: 700, hour: 19 },
  { name: "Neha Kulkarni", kind: "occasional", base: 300, hour: 18.5 },
  { name: "Vikram Nair", kind: "occasional", base: 450, hour: 20 },
  { name: "Arjun Mehra", kind: "daily", base: 60, hour: 7 },
  { name: "Dinesh Pillai", kind: "weekly", base: 500, hour: 10 },
  { name: "Nisha Khan", kind: "occasional", base: 250, hour: 16 },
  { name: "Bhavesh Jain", kind: "weekly", base: 1200, hour: 11.5 },
  { name: "Zoya Siddiqui", kind: "occasional", base: 200, hour: 17.5 },
  { name: "Ravi Teja", kind: "daily", base: 140, hour: 8.25 },
  { name: "Tanvi Desai", kind: "occasional", base: 350, hour: 19.5 },
  { name: "Yusuf Ali", kind: "weekly", base: 800, hour: 13 },
  { name: "Hema Malhotra", kind: "occasional", base: 280, hour: 10.5 },
  { name: "Gopal Krishnan", kind: "daily", base: 90, hour: 6.75 },
  { name: "Meera Bhat", kind: "weekly", base: 600, hour: 17 },
  { name: "Sanjay Tiwari", kind: "occasional", base: 400, hour: 20.5 },
  { name: "Asha Menon", kind: "weekly", base: 750, hour: 9.5 },
  { name: "Farhan Qureshi", kind: "occasional", base: 220, hour: 21 },
  { name: "Lakshmi Reddy", kind: "daily", base: 110, hour: 7.75 },
  { name: "Manoj Dubey", kind: "weekly", base: 950, hour: 18 },
  { name: "Priya Caterers", kind: "business", base: 4800, hour: 15, email: "orders@priyacaterers.example.com" },
  { name: "Rohit Saxena", kind: "occasional", base: 330, hour: 19 },
  { name: "Simran Kaur", kind: "weekly", base: 680, hour: 12.5 },
  { name: "Kiran Ghosh", kind: "occasional", base: 260, hour: 16.5 },
  { name: "Deepak Mishra", kind: "daily", base: 75, hour: 8.75 },
  { name: "Rekha Agrawal", kind: "weekly", base: 820, hour: 11 },
  { name: "Harish Gowda", kind: "occasional", base: 380, hour: 18.75 },
  { name: "Shabana Begum", kind: "weekly", base: 560, hour: 10 },
  { name: "Naveen Shetty", kind: "occasional", base: 290, hour: 20 },
  { name: "Usha Pandey", kind: "daily", base: 95, hour: 9.25 },
  { name: "Vijay Chauhan", kind: "occasional", base: 410, hour: 17.25 },
  { name: "Geeta Bansal", kind: "weekly", base: 720, hour: 12 },
  { name: "Mohan Lal", kind: "occasional", base: 180, hour: 7.25 },
];

const LABELS: { max: number; options: [string, string][] }[] = [
  { max: 60, options: [["Doodh", "Dairy"], ["Bread aur anda", "Breakfast"], ["Chai aur biscuit", "Snacks"], ["Maachis aur namak", "Household"], ["Parle-G", "Snacks"]] },
  { max: 200, options: [["Doodh aur bread", "Dairy"], ["Maggi aur biscuit", "Snacks"], ["Sabun aur surf", "Household"], ["Anda aur bread", "Breakfast"], ["Haldi aur mirch", "Spices"]] },
  { max: 800, options: [["Atta aur dal", "Staples"], ["Chawal aur tel", "Staples"], ["Rashan ka saaman", "Staples"], ["Cheeni aur chai patti", "Staples"], ["Tel aur masale", "Staples"]] },
  { max: 3000, options: [["Hafte ka rashan", "Monthly ration"], ["Atta, chawal, dal", "Monthly ration"], ["Ghar ka saaman", "Monthly ration"]] },
  { max: Infinity, options: [["Mahine ka saaman", "Bulk order"], ["Thok order", "Bulk order"]] },
];

function label(rupees: number, r: () => number): [string, string] {
  const band = LABELS.find((b) => rupees <= b.max)!;
  return band.options[Math.floor(r() * band.options.length)];
}

function round5(x: number): number {
  return Math.max(10, Math.round(x / 5) * 5);
}

export function seed(conn: DatabaseSync): void {
  const r = rng(20261130);
  const nowMs = Date.now();
  const today = istDay(nowMs);
  const at = (daysAgo: number, hour: number) => istDayStart(today - daysAgo) + hour * HOUR;
  const ins = (sql: string, ...p: (string | number | null)[]) => Number(conn.prepare(sql).run(...p).lastInsertRowid);

  conn.exec("begin");
  try {
    const settings: Record<string, string> = {
      shop_name: "Gupta General Store",
      shop_phone: "9820012345",
      shop_city: "Pune",
      merchant_upi: process.env.MERCHANT_UPI_ID || "guptastore@upi",
      staff_udhaar_limit_paise: "100000",
      call_start_hour: "9",
      call_end_hour: "21",
      clock_offset_ms: "0",
      seeded_at: String(nowMs),
    };
    for (const [k, v] of Object.entries(settings)) ins("insert into settings (key, value) values (?, ?)", k, v);

    ins("insert into users (id, name, role, pin, phone) values (1, 'Mahesh Gupta', 'owner', '1234', '9820012345')");
    ins("insert into users (id, name, role, pin, phone) values (2, 'Raju', 'staff', '1111', '9820054321')");
    ins("insert into users (id, name, role, pin, phone) values (3, 'Meena', 'staff', '2222', '9820067890')");

    ITEMS.forEach((it) =>
      ins("insert into items (name, aliases, unit, price_paise, cost_paise) values (?, ?, ?, ?, ?)",
        it.name, it.aliases, it.unit, Math.round(it.price * 100), Math.round(it.cost * 100)),
    );

    // Each supplier is cheapest on some items, so comparing quotes is worth it.
    const agarwal = ins(
      "insert into suppliers (name, phone, is_regular, price_factor, delivery, credit_days, item_bias) values (?, ?, 1, 1.0, ?, 15, ?)",
      "Agarwal Traders", "9822001100", "Kal subah", JSON.stringify({ Chawal: 0.95, Atta: 0.97, Cheeni: 0.99 }),
    );
    const mehta = ins(
      "insert into suppliers (name, phone, is_regular, price_factor, delivery, credit_days, item_bias) values (?, ?, 0, 1.02, ?, 0, ?)",
      "Mehta Wholesale", "9822002200", "Aaj shaam", JSON.stringify({ "Fortune tel": 0.9, "Toor dal": 0.95, Surf: 0.96 }),
    );
    ins(
      "insert into suppliers (name, phone, is_regular, price_factor, delivery, credit_days, item_bias) values (?, ?, 0, 1.03, ?, 7, ?)",
      "Gupta Distributors", "9822003300", "2 din mein", JSON.stringify({ Maggi: 0.9, "Parle-G": 0.93, "Good Day": 0.92 }),
    );

    // Customers and 90 days of payments.
    const ids: Record<string, number> = {};
    CUSTOMERS.forEach((c, i) => {
      const phone = `9${String(8_100_000_000 + Math.floor(r() * 899_999_999) + i).slice(0, 9)}`;
      ids[c.name] = ins(
        "insert into customers (name, phone, email, created_at) values (?, ?, ?, ?)",
        c.name, phone, c.email ?? null, at(120 + i, 10),
      );
    });

    const pay = (cid: number | null, rupees: number, when: number, method: string, lbl?: [string, string], billId?: number) => {
      if (when > nowMs) return;
      const [l, cat] = lbl ?? label(rupees, r);
      ins(
        "insert into payments (customer_id, amount_paise, method, paid_at, label, category, bill_id) values (?, ?, ?, ?, ?, ?, ?)",
        cid, Math.round(rupees * 100), method, Math.round(when), l, cat, billId ?? null,
      );
    };

    for (let d = 90; d >= 0; d--) {
      const weekday = new Date(istDayStart(today - d) + 6 * HOUR).getUTCDay();
      const busy = weekday === 0 || weekday === 6 ? 1.25 : 1;
      for (const c of CUSTOMERS) {
        const cid = ids[c.name];
        const jitter = (r() - 0.5) * 0.8;
        if (c.kind === "daily" && r() < 0.8) pay(cid, round5(c.base * (0.8 + r() * 0.5)), at(d, c.hour + jitter), "upi");
        if (c.kind === "quiet" && d >= 12 && r() < 0.85) pay(cid, round5(c.base * (0.8 + r() * 0.4)), at(d, c.hour + jitter), "upi");
        if (c.kind === "weekly" && weekday === (cid % 7) && r() < 0.85) pay(cid, round5(c.base * (0.7 + r() * 0.6)), at(d, c.hour + jitter), "upi");
        if (c.kind === "occasional" && r() < 0.12) pay(cid, round5(c.base * (0.5 + r())), at(d, c.hour + jitter), r() < 0.7 ? "upi" : "cash");
      }
      const walkIns = Math.round((32 + r() * 18) * busy);
      for (let w = 0; w < walkIns; w++) {
        const hour = r() < 0.45 ? 7 + r() * 4 : r() < 0.75 ? 17 + r() * 4.5 : 11 + r() * 6;
        const amt = r() < 0.7 ? 10 + r() * 120 : 120 + r() * 500;
        pay(null, round5(amt), at(d, hour), r() < 0.75 ? "upi" : "cash");
      }
    }

    // Udhaar (credit). Balances: Ramesh Sharma ₹1,250 (oldest 18 days, limit ₹1,500), Ramesh Patel ₹300,
    // Sunita Rao ₹800 (22 days). A few more small ones, and some older udhaar that was paid back.
    const led = (name: string, kind: "udhaar" | "payment", rupees: number, daysAgo: number, note: string, by = 1) =>
      ins("insert into ledger (customer_id, kind, amount_paise, note, created_by, created_at) values (?, ?, ?, ?, ?, ?)",
        ids[name], kind, rupees * 100, note, by, at(daysAgo, 18));
    led("Ramesh Sharma", "udhaar", 600, 45, "Rashan");
    led("Ramesh Sharma", "payment", 600, 38, "UPI se diye");
    led("Ramesh Sharma", "udhaar", 450, 18, "Atta, dal, tel");
    led("Ramesh Sharma", "udhaar", 500, 12, "Hafte ka saaman", 2);
    led("Ramesh Sharma", "udhaar", 300, 5, "Doodh aur bread ka hisaab", 3);
    led("Ramesh Patel", "udhaar", 300, 6, "Chawal");
    led("Sunita Rao", "udhaar", 800, 22, "Mahine ka saaman");
    led("Suresh Yadav", "udhaar", 420, 9, "Tel aur cheeni", 2);
    led("Pooja Iyer", "udhaar", 150, 3, "Doodh");
    led("Dinesh Pillai", "udhaar", 1000, 30, "Rashan");
    led("Dinesh Pillai", "payment", 1000, 21, "Cash");
    led("Meera Bhat", "udhaar", 260, 11, "Sabun, surf");
    conn.prepare("update customers set credit_limit_paise = ? where id = ?").run(150000, ids["Ramesh Sharma"]);
    conn.prepare("update customers set credit_limit_paise = ? where id = ?").run(100000, ids["Suresh Yadav"]);
    conn.prepare("update customers set notes = ? where id = ?").run("Har mahine 5 tareekh ko bill. Accounts wale Mr. Desai se baat karo.", ids["Hotel Shree Krishna"]);

    // Bills.
    let billNo = 101;
    type Line = [string, number] | { name: string; qty: number; unit: string; price: number };
    const bill = (name: string, lines: Line[], daysAgo: number, status: "pending" | "paid" | "overdue" | "cancelled",
      opts: { dueIn?: number; recurringId?: number; gst?: string; sentVia?: string } = {}) => {
      const items = lines.map((ln) => {
        if (!Array.isArray(ln)) {
          return { name: ln.name, qty: ln.qty, unit: ln.unit, price_paise: ln.price * 100, total_paise: Math.round(ln.price * 100 * ln.qty) };
        }
        const [item, qty] = ln;
        const it = ITEMS.find((x) => x.name === item)!;
        return { name: it.name, qty, unit: it.unit, price_paise: it.price * 100, total_paise: Math.round(it.price * 100 * qty) };
      });
      const subtotal = items.reduce((s, x) => s + x.total_paise, 0);
      const gst = opts.gst ? Math.round(subtotal * 0.05) : 0;
      const created = at(daysAgo, 11);
      const due = istDayStart(today - daysAgo + (opts.dueIn ?? 7));
      const number = `HB-${billNo++}`;
      const token = `t${number.toLowerCase().replace("-", "")}${Math.floor(r() * 1e8).toString(36)}`;
      const paidAt = status === "paid" ? created + (2 + r() * 3) * DAY : null;
      const id = ins(
        `insert into bills (number, customer_id, items, subtotal_paise, gst_paise, total_paise, gst_number, due_date, status,
           pay_token, created_by, created_at, paid_at, sent_via, recurring_id) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
        number, ids[name], JSON.stringify(items), subtotal, gst, subtotal + gst, opts.gst ?? null, due, status, token, created,
        paidAt, opts.sentVia ?? "whatsapp", opts.recurringId ?? null,
      );
      const ev = (when: number, kind: string, text: string) =>
        ins("insert into bill_events (bill_id, at, kind, text) values (?, ?, ?, ?)", id, Math.round(when), kind, text);
      ev(created, "created", "Bill bana");
      ev(created + 60_000, "sent", `Bill ${opts.sentVia === "email" ? "email" : "WhatsApp"} pe bheja`);
      if (status === "paid" && paidAt) {
        pay(ids[name], (subtotal + gst) / 100, paidAt, "upi_link", ["Bill " + number, "Bill payment"], id);
        ev(paidAt, "paid", "UPI se paid · auto-matched");
      }
      if (status === "overdue") ev(due + (3 + 1) * DAY, "overdue", "Due date nikal gayi, reminder bheja");
      if (status === "cancelled") ev(created + DAY, "cancelled", "Bill cancel kiya");
      return id;
    };

    // Hotel Shree Krishna: monthly recurring ₹6,200 on the 5th, 3 days' grace, call if unpaid.
    const { d: dom } = istParts(nowMs);
    const recur = ins(
      "insert into recurring (customer_id, amount_paise, frequency, day, grace_days, call_remind, created_at) values (?, ?, 'monthly', 5, 3, 1, ?)",
      ids["Hotel Shree Krishna"], 620000, at(80, 10),
    );
    const hotel = [{ name: "Mahine ka saaman", qty: 1, unit: "", price: 6200 }];
    bill("Hotel Shree Krishna", hotel, 63 + (dom - 5), "paid", { recurringId: recur, sentVia: "email", dueIn: 3 });
    bill("Hotel Shree Krishna", hotel, 33 + (dom - 5), "paid", { recurringId: recur, sentVia: "email", dueIn: 3 });
    bill("Priya Caterers", [["Besan", 20], ["Fortune tel", 10], ["Poha", 15]], 26, "paid", { sentVia: "email" });
    bill("Bhavesh Jain", [["Atta", 10], ["Chawal", 10], ["Toor dal", 3]], 15, "paid");
    bill("Anil Verma", [["Cheeni", 5], ["Chai patti", 2]], 9, "paid");
    bill("Kavita Joshi", [["Atta", 10], ["Fortune tel", 4], ["Chawal", 5]], 14, "overdue", { dueIn: 5, sentVia: "email" });
    bill("Yusuf Ali", [["Surf", 2], ["Sabun", 6], ["Haldi", 2]], 4, "pending", { dueIn: 5 });
    bill("Priya Caterers", [["Besan", 15], ["Fortune tel", 8], ["Poha", 10], ["Lal mirch", 6]], 2, "pending", { dueIn: 10, sentVia: "email", gst: "27AAKFP5678L1ZB" });
    bill("Simran Kaur", [["Maggi", 12], ["Good Day", 6]], 20, "cancelled");
    bill("Manoj Dubey", [["Chawal", 10], ["Toor dal", 2], ["Atta", 10]], 1, "pending", { dueIn: 7 });

    // An earlier reminder call: Kavita Joshi picked up and promised to pay today.
    const kavitaBill = conn.prepare("select id, total_paise from bills where customer_id = ? and status = 'overdue'").get(ids["Kavita Joshi"]) as { id: number; total_paise: number };
    ins(
      `insert into calls (kind, customer_id, bill_id, amount_paise, status, outcome, promised_date, summary, transcript, link_sent,
         mode, created_at, ended_at) values ('customer', ?, ?, ?, 'done', 'will_pay', ?, ?, ?, 1, 'demo', ?, ?)`,
      ids["Kavita Joshi"], kavitaBill.id, kavitaBill.total_paise, istDayStart(today),
      "Kavita ji bhool gayi thi. Aaj tak pay karne ka promise kiya; payment link email pe bheja.",
      JSON.stringify([
        { role: "agent", text: "Namaste Kavita ji, main Gupta General Store se bol rahi hoon. Aapka ₹" + kavitaBill.total_paise / 100 + " ka bill baaki hai." },
        { role: "customer", text: "Arre haan, bhool gayi thi. Link bhej do, main parso tak kar dungi." },
        { role: "agent", text: "Ji, link aapke email pe bhej diya hai. Dhanyavaad!" },
      ]),
      at(2, 11), at(2, 11.02),
    );

    // Supplier orders: the shop owes Agarwal ₹8,450 from 12 days ago; Mehta's order is paid.
    ins("insert into supplier_orders (supplier_id, lines, total_paise, paid, created_at) values (?, ?, ?, 0, ?)",
      agarwal, JSON.stringify([{ name: "Atta", qty: 100, unit: "kg", price_paise: 3600 }, { name: "Chawal", qty: 50, unit: "kg", price_paise: 4100 }]),
      845000, at(12, 10));
    ins("insert into supplier_orders (supplier_id, lines, total_paise, paid, created_at) values (?, ?, ?, 1, ?)",
      mehta, JSON.stringify([{ name: "Fortune tel", qty: 30, unit: "litre", price_paise: 13800 }]), 414000, at(20, 16));

    conn.exec("commit");
  } catch (e) {
    conn.exec("rollback");
    throw e;
  }
}
