import "server-only";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { seed } from "./seed";

/**
 * One SQLite file holds the whole shop. It is created and filled with demo data on first start,
 * so the app runs with `docker compose up` and no setup. Money is integer paise; times are epoch ms.
 */

const SCHEMA = `
create table if not exists settings (key text primary key, value text not null);

create table if not exists users (
  id integer primary key, name text not null, role text not null check (role in ('owner','staff')),
  pin text not null, phone text
);

create table if not exists customers (
  id integer primary key, name text not null, phone text, email text, notes text,
  credit_limit_paise integer, do_not_call integer not null default 0,
  merged_into integer, created_at integer not null
);

create table if not exists items (
  id integer primary key, name text not null, aliases text not null default '',
  unit text not null, price_paise integer not null, cost_paise integer not null
);

create table if not exists suppliers (
  id integer primary key, name text not null, phone text, is_regular integer not null default 0,
  price_factor real not null default 1, delivery text not null default 'Kal',
  credit_days integer not null default 0, item_bias text not null default '{}'
);

create table if not exists ledger (
  id integer primary key, customer_id integer not null, kind text not null check (kind in ('udhaar','payment')),
  amount_paise integer not null, note text, created_by integer, created_at integer not null,
  undone integer not null default 0
);

create table if not exists bills (
  id integer primary key, number text not null unique, customer_id integer, items text not null,
  subtotal_paise integer not null, gst_paise integer not null default 0, total_paise integer not null,
  gst_number text, due_date integer, status text not null check (status in ('pending','paid','overdue','cancelled')),
  pay_token text not null unique, created_by integer, created_at integer not null, paid_at integer,
  sent_via text, recurring_id integer, reminded_at integer, undone integer not null default 0
);

create table if not exists bill_events (
  id integer primary key, bill_id integer not null, at integer not null, kind text not null, text text not null
);

create table if not exists payments (
  id integer primary key, customer_id integer, amount_paise integer not null, method text not null,
  paid_at integer not null, label text, category text, bill_id integer, created_by integer
);

create table if not exists pay_links (
  token text primary key, customer_id integer not null, amount_paise integer not null,
  status text not null default 'open', created_at integer not null, paid_at integer
);

create table if not exists recurring (
  id integer primary key, customer_id integer not null, amount_paise integer not null,
  frequency text not null check (frequency in ('weekly','monthly')), day integer not null,
  grace_days integer not null default 3, call_remind integer not null default 0,
  active integer not null default 1, created_at integer not null
);

create table if not exists calls (
  id integer primary key, kind text not null check (kind in ('customer','supplier')),
  customer_id integer, supplier_id integer, bill_id integer, quote_request_id integer,
  amount_paise integer, status text not null, outcome text, promised_date integer, summary text,
  transcript text not null default '[]', link_sent integer not null default 0, mode text not null,
  attempt_id text, call_token text, created_at integer not null, ended_at integer
);

create table if not exists quote_requests (
  id integer primary key, items text not null, status text not null, created_at integer not null,
  created_by integer, result text
);

create table if not exists quotes (
  id integer primary key, request_id integer not null, supplier_id integer not null, lines text not null,
  delivery text, credit_days integer, total_paise integer, status text not null, created_at integer not null
);

create table if not exists supplier_orders (
  id integer primary key, supplier_id integer not null, request_id integer, lines text not null,
  total_paise integer not null, paid integer not null default 0, created_at integer not null
);

create table if not exists approvals (
  id integer primary key, kind text not null, payload text not null, requested_by integer not null,
  status text not null default 'pending', created_at integer not null, decided_at integer
);

create table if not exists actions (
  id integer primary key, user_id integer not null, kind text not null, undo text not null,
  created_at integer not null, undone integer not null default 0
);

create table if not exists pending (
  user_id integer primary key, kind text not null, payload text not null, created_at integer not null
);

create table if not exists agent_log (
  id integer primary key, user_id integer, text text not null, intent text, reply text, lang text,
  engine text, ms integer, created_at integer not null
);

create index if not exists ix_payments_time on payments (paid_at);
create index if not exists ix_payments_customer on payments (customer_id, paid_at);
create index if not exists ix_ledger_customer on ledger (customer_id, created_at);
create index if not exists ix_bills_customer on bills (customer_id, status);
`;

type G = typeof globalThis & { __hisaabDb?: DatabaseSync };

export function dataDir(): string {
  return process.env.DATA_DIR || path.join(process.cwd(), "data");
}

export function db(): DatabaseSync {
  const g = globalThis as G;
  if (g.__hisaabDb) return g.__hisaabDb;
  const dir = dataDir();
  fs.mkdirSync(dir, { recursive: true });
  const conn = new DatabaseSync(path.join(dir, "hisaab.db"));
  conn.exec("pragma journal_mode = wal; pragma foreign_keys = off; pragma busy_timeout = 3000;");
  conn.exec(SCHEMA);
  const seeded = conn.prepare("select value from settings where key = 'seeded_at'").get();
  if (!seeded) seed(conn);
  g.__hisaabDb = conn;
  return conn;
}

/** Wipe everything and load fresh demo data. */
export function resetDemo(): void {
  const conn = db();
  const tables = conn
    .prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%'")
    .all() as { name: string }[];
  conn.exec("begin");
  for (const t of tables) conn.exec(`delete from ${t.name}`);
  conn.exec("commit");
  seed(conn);
}

type Param = string | number | bigint | null | Uint8Array;

export function all<T>(sql: string, ...params: Param[]): T[] {
  return db().prepare(sql).all(...params) as T[];
}

export function one<T>(sql: string, ...params: Param[]): T | undefined {
  return db().prepare(sql).get(...params) as T | undefined;
}

export function run(sql: string, ...params: Param[]): { id: number; changes: number } {
  const r = db().prepare(sql).run(...params);
  return { id: Number(r.lastInsertRowid), changes: Number(r.changes) };
}

export function tx<T>(fn: () => T): T {
  const conn = db();
  conn.exec("begin");
  try {
    const out = fn();
    conn.exec("commit");
    return out;
  } catch (e) {
    conn.exec("rollback");
    throw e;
  }
}

export function getSetting(key: string, fallback = ""): string {
  return one<{ value: string }>("select value from settings where key = ?", key)?.value ?? fallback;
}

export function setSetting(key: string, value: string): void {
  run("insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value", key, value);
}
