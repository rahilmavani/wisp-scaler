import "server-only";
import { all } from "./db";
import { normalise } from "./lang";

/** Loose matching for names and items typed by speech-to-text: "Rames" → Ramesh, "चीनी" → Cheeni. */

export function lev(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

/** Collapse spelling variants speech-to-text produces: aa→a, ee→i, sh→s, w→v, doubled letters. */
export function phonetic(s: string): string {
  return s.toLowerCase()
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/aa/g, "a").replace(/ee/g, "i").replace(/oo/g, "u").replace(/ii/g, "i")
    .replace(/sh/g, "s").replace(/w/g, "v").replace(/ph/g, "f").replace(/z/g, "j")
    .replace(/(.)\1+/g, "$1")
    .replace(/h(?=[^aeiou]|$)/g, "")
    .replace(/a$/, "");
}

export function similar(a: string, b: string): number {
  const x = phonetic(a), y = phonetic(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const d = lev(x, y);
  return 1 - d / Math.max(x.length, y.length);
}

export interface CustomerMatch { id: number; name: string; score: number; via: "full" | "first" | "last" | "fuzzy" }

const NAME_STOP = new Set([
  "ko", "ka", "ki", "ke", "ne", "se", "ji", "bhai", "sahab", "saab", "madam", "aunty", "uncle", "ka", "liye", "for", "the", "mr", "mrs",
  "udhaar", "udhar", "likho", "likh", "do", "de", "diye", "bill", "call", "karo", "kar", "hisaab", "hisab", "baaki", "baki", "kitna",
  "limit", "rakho", "har", "mahine", "hafte", "payment", "paid", "cash", "upi", "aur", "and", "ek", "naya", "new", "customer",
]);

export function activeNames(): { id: number; name: string }[] {
  return all<{ id: number; name: string }>("select id, name from customers where merged_into is null");
}

/** Find customers mentioned in `text`. Several hits on the same first name means "ask which one". */
export function findCustomers(text: string): { matches: CustomerMatch[]; query: string | null } {
  const t = normalise(text);
  const toks = t.split(/\s+/).filter((w) => w && !/^\d/.test(w));
  const customers = activeNames();
  const scored: CustomerMatch[] = [];
  for (const c of customers) {
    const parts = normalise(c.name).split(/\s+/);
    const first = parts[0];
    const last = parts.length > 1 ? parts[parts.length - 1] : null;
    let best: CustomerMatch | null = null;
    // Full name anywhere (two consecutive tokens).
    for (let i = 0; i < toks.length - (parts.length - 1); i++) {
      const window = toks.slice(i, i + parts.length).join(" ");
      const s = similar(window, parts.join(" "));
      if (s >= 0.84 && (!best || s + 1 > best.score)) best = { id: c.id, name: c.name, score: s + 1, via: "full" };
    }
    if (!best) {
      for (const tok of toks) {
        if (NAME_STOP.has(tok) || tok.length < 3) continue;
        const sf = similar(tok, first);
        if (sf >= 0.8 && (!best || sf > best.score)) best = { id: c.id, name: c.name, score: sf, via: "first" };
        if (last) {
          const sl = similar(tok, last);
          if (sl >= 0.86 && (!best || sl > best.score)) best = { id: c.id, name: c.name, score: sl, via: "last" };
        }
      }
    }
    if (best) scored.push(best);
  }
  scored.sort((a, b) => b.score - a.score);
  if (!scored.length) return { matches: [], query: guessNameToken(toks) };
  const top = scored[0];
  // A full-name hit beats first-name-only hits; otherwise keep every match that is about as good.
  const keep = top.via === "full" ? scored.filter((s) => s.via === "full" && s.score >= top.score - 0.05) : scored.filter((s) => s.score >= top.score - 0.06);
  // "Sharma" alone picks Ramesh Sharma over other Rameshes; last-name matches are specific.
  return { matches: keep, query: top.name };
}

function guessNameToken(toks: string[]): string | null {
  const idx = toks.findIndex((w, i) => ["ko", "ka", "ki", "ke", "ne", "se", "ji"].includes(toks[i + 1] ?? "") && !NAME_STOP.has(w) && w.length >= 3);
  return idx >= 0 ? toks[idx] : null;
}

/** Resolve a customer name the AI extracted ("Ramesh", "रमेश शर्मा"). */
export function resolveCustomerName(name: string): CustomerMatch[] {
  return findCustomers(name).matches;
}

export interface Item { id: number; name: string; aliases: string; unit: string; price_paise: number; cost_paise: number }

export function items(): Item[] {
  return all<Item>("select * from items order by name");
}

export function findItem(words: string): Item | null {
  const q = normalise(words).replace(/\b(ka|ki|ke|wala|wali|packet|packets|kilo|kg|litre|liter|ltr|dabba|dabbe|piece|pcs)\b/g, " ").replace(/\s+/g, " ").trim();
  if (!q) return null;
  let best: { item: Item; score: number } | null = null;
  for (const it of items()) {
    const names = [it.name, ...it.aliases.split(",")].map((n) => normalise(n)).filter(Boolean);
    for (const n of names) {
      let s = similar(q, n);
      if (n.length >= 3 && new RegExp(`(^|\\s)${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$)`).test(q)) s = Math.max(s, 0.9 + n.length / 100);
      if (s > (best?.score ?? 0)) best = { item: it, score: s };
    }
  }
  return best && best.score >= 0.78 ? best.item : null;
}
