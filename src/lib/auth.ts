import "server-only";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { one } from "./db";

/** Owner and staff log in with a 4-digit PIN. The session cookie is "<userId>.<hmac>". */

export type Role = "owner" | "staff";
export interface User { id: number; name: string; role: Role; phone: string | null }

const COOKIE = "hb_session";

function secret(): string {
  return process.env.SESSION_SECRET || "hisaab-bolo-local-demo-secret";
}

function sign(id: number): string {
  const mac = crypto.createHmac("sha256", secret()).update(String(id)).digest("base64url").slice(0, 24);
  return `${id}.${mac}`;
}

export function verifyToken(token: string | undefined): number | null {
  if (!token) return null;
  const [id] = token.split(".");
  const n = Number(id);
  if (!Number.isInteger(n)) return null;
  const expected = sign(n);
  if (expected.length !== token.length) return null;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(token)) ? n : null;
}

export async function currentUser(): Promise<User | null> {
  const jar = await cookies();
  const id = verifyToken(jar.get(COOKIE)?.value);
  if (id == null) return null;
  return one<User>("select id, name, role, phone from users where id = ?", id) ?? null;
}

export async function login(userId: number, pin: string): Promise<User | null> {
  const u = one<User & { pin: string }>("select id, name, role, phone, pin from users where id = ?", userId);
  if (!u || u.pin !== pin) return null;
  const jar = await cookies();
  jar.set(COOKIE, sign(u.id), { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return { id: u.id, name: u.name, role: u.role, phone: u.phone };
}

export async function logout(): Promise<void> {
  const jar = await cookies();
  jar.delete(COOKIE);
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function requireUser(): Promise<User> {
  const u = await currentUser();
  if (!u) throw new HttpError(401, "Please log in");
  return u;
}

export async function requireOwner(): Promise<User> {
  const u = await requireUser();
  if (u.role !== "owner") throw new HttpError(403, "Sirf owner yeh kar sakte hain");
  return u;
}

/** Wrap a route handler: turns HttpError into a JSON error response. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (e) {
      if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
      console.error(e);
      return Response.json({ error: "Kuch gadbad ho gayi. Phir se try karein." }, { status: 500 });
    }
  };
}
