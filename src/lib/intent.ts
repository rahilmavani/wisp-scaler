/**
 * What the owner asked for. Both the AI parser (Claude) and the built-in parser (no key needed)
 * produce this shape; the agent then checks permissions, asks for confirmation and runs it.
 * One sentence = one action: if someone asks for two things, we do the first and say so.
 */

export type RangePreset = "today" | "yesterday" | "this_week" | "last_week" | "this_month" | "last_month" | "last_n_days" | "last_n_months";

export interface Range { preset: RangePreset; n: number | null }

export interface WantItem { name: string; qty: number; unit: string | null }

export type IntentKind =
  | "create_bill" | "add_udhaar" | "record_payment" | "set_limit" | "set_recurring" | "remind_dues" | "call_customer"
  | "supplier_quotes" | "supplier_match" | "order_best" | "sales" | "customer_summary" | "customer_due" | "list_dues"
  | "add_customer" | "set_price" | "approve" | "reject" | "yes" | "no" | "undo" | "help" | "off_topic" | "unclear";

export interface Intent {
  kind: IntentKind;
  customer: string | null;
  amount: number | null;
  items: WantItem[];
  range: Range | null;
  frequency: "weekly" | "monthly" | null;
  day: number | null;
  supplier: string | null;
  min_days: number | null;
  method: "cash" | "upi" | null;
  phone: string | null;
  send_via: "whatsapp" | "email" | null;
  /** The sentence asked for more than one action. */
  multiple: boolean;
}

export function blankIntent(kind: IntentKind): Intent {
  return {
    kind, customer: null, amount: null, items: [], range: null, frequency: null, day: null, supplier: null,
    min_days: null, method: null, phone: null, send_via: null, multiple: false,
  };
}

export const INTENT_KINDS: IntentKind[] = [
  "create_bill", "add_udhaar", "record_payment", "set_limit", "set_recurring", "remind_dues", "call_customer",
  "supplier_quotes", "supplier_match", "order_best", "sales", "customer_summary", "customer_due", "list_dues",
  "add_customer", "set_price", "approve", "reject", "yes", "no", "undo", "help", "off_topic", "unclear",
];

/** Actions that change data or reach people: these always need a "haan" first. */
export const WRITE_KINDS = new Set<IntentKind>([
  "create_bill", "add_udhaar", "record_payment", "set_limit", "set_recurring", "remind_dues", "call_customer",
  "supplier_quotes", "supplier_match", "order_best", "add_customer", "set_price",
]);

/** What staff may do. Everything else is owner-only. */
export const STAFF_KINDS = new Set<IntentKind>([
  "create_bill", "add_udhaar", "record_payment", "customer_due", "list_dues", "add_customer",
  "yes", "no", "undo", "help", "off_topic", "unclear",
]);
