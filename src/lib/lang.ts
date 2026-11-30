/**
 * Language helpers for what Wispr Flow types: script detection, a rough Devanagari → Roman
 * transliteration (so "रमेश" matches "Ramesh"), Indic digits, and spoken numbers in Hindi and English
 * ("dedh sau" = 150, "saade teen sau" = 350, "paanch sau bees" = 520, "two-fifty" = 250).
 */

export type Lang = "hi" | "en" | "mr" | "gu" | "kn" | "ta" | "te" | "bn" | "pa" | "ml" | "od";

export const LANG_NAMES: Record<Lang, string> = {
  hi: "Hindi", en: "English", mr: "Marathi", gu: "Gujarati", kn: "Kannada", ta: "Tamil", te: "Telugu",
  bn: "Bengali", pa: "Punjabi", ml: "Malayalam", od: "Odia",
};

const BLOCKS: [Lang, number][] = [
  ["hi", 0x0900], ["bn", 0x0980], ["pa", 0x0a00], ["gu", 0x0a80], ["od", 0x0b00], ["ta", 0x0b80], ["te", 0x0c00], ["kn", 0x0c80], ["ml", 0x0d00],
];

const HINGLISH = /\b(ko|ka|ki|ke|hai|hain|kitna|kitni|kitne|likho|likh|diye|de|do|dena|baaki|baki|udhaar|udhar|aaj|kal|haan|nahi|nahin|bhej|karo|kar|chahiye|wala|wale|sab|sabko|jinka|hafte|mahine|din|aaya|gaya|batao|dikhao|mein|se|ne|aur|ji|bhai|rakho|yaad|dila|kaisa|kaun|kisne|kya|abhi|ek|teen|paanch|sau|hazaar)\b/gi;
const MARATHI = /(आहे|द्या|करा|किती|काय|माझ|झाले|पाठवा|लिहा|उधारी)/;

export function detectLang(text: string): Lang {
  const counts = new Map<Lang, number>();
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    for (const [lang, base] of BLOCKS) {
      if (cp >= base && cp < base + 0x80) counts.set(lang, (counts.get(lang) ?? 0) + 1);
    }
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (top && top[1] >= 2) {
    if (top[0] === "hi" && MARATHI.test(text)) return "mr";
    return top[0];
  }
  const hits = text.match(HINGLISH)?.length ?? 0;
  const words = text.split(/\s+/).filter(Boolean).length;
  return hits >= 1 && hits / Math.max(words, 1) >= 0.12 ? "hi" : "en";
}

// --- Devanagari → Roman (good enough to match names and keywords) ---
const CONS: Record<string, string> = {
  क: "k", ख: "kh", ग: "g", घ: "gh", ङ: "n", च: "ch", छ: "chh", ज: "j", झ: "jh", ञ: "n", ट: "t", ठ: "th", ड: "d", ढ: "dh", ण: "n",
  त: "t", थ: "th", द: "d", ध: "dh", न: "n", प: "p", फ: "ph", ब: "b", भ: "bh", म: "m", य: "y", र: "r", ल: "l", व: "v", श: "sh",
  ष: "sh", स: "s", ह: "h", क़: "q", ख़: "kh", ग़: "g", ज़: "z", ड़: "d", ढ़: "rh", फ़: "f", ळ: "l",
};
const VOWELS: Record<string, string> = { अ: "a", आ: "aa", इ: "i", ई: "ee", उ: "u", ऊ: "oo", ए: "e", ऐ: "ai", ओ: "o", औ: "au", ऋ: "ri", ऑ: "o" };
const MATRAS: Record<string, string> = { "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ृ": "ri", "ॉ": "o", "ॅ": "e" };
const VIRAMA = "्";

export function translitDevanagari(input: string): string {
  const chars = [...input.normalize("NFC")];
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    const next = chars[i + 1];
    if (CONS[c] !== undefined) {
      out += CONS[c];
      if (next === VIRAMA) { i++; continue; }
      if (next && MATRAS[next] !== undefined) { out += MATRAS[next]; i++; continue; }
      // Inherent "a", dropped at the end of a word (रमेश → ramesh, not ramesha).
      const endOfWord = !next || !/[ऀ-ॿ]/.test(next) || next === "ं" || next === "ँ" || next === "ः";
      if (!endOfWord) out += "a";
      continue;
    }
    if (VOWELS[c] !== undefined) { out += VOWELS[c]; continue; }
    if (c === "ं" || c === "ँ") { out += "n"; continue; }
    if (c === "ः" || c === "़") continue;
    if (c === "।") { out += "."; continue; }
    out += c;
  }
  return out;
}

export function indicDigitsToAscii(s: string): string {
  return s.replace(/[०-९০-৯੦-੯૦-૯୦-୯௦-௯౦-౯೦-೯൦-൯]/g, (d) => {
    const cp = d.codePointAt(0)!;
    return String((cp - 0x0966) % 0x80);
  });
}

// --- Spoken numbers ---
const SMALL: Record<string, number> = {
  ek: 1, one: 1, do: 2, two: 2, teen: 3, three: 3, char: 4, chaar: 4, chār: 4, four: 4, paanch: 5, panch: 5, pach: 5, five: 5,
  chhe: 6, chhah: 6, chah: 6, cheh: 6, six: 6, saat: 7, seven: 7, aath: 8, eight: 8, nau: 9, nine: 9, das: 10, dus: 10, ten: 10,
  gyarah: 11, eleven: 11, barah: 12, twelve: 12, terah: 13, thirteen: 13, chaudah: 14, fourteen: 14, pandrah: 15, fifteen: 15,
  solah: 16, sixteen: 16, satrah: 17, seventeen: 17, atharah: 18, eighteen: 18, unnis: 19, nineteen: 19, bees: 20, twenty: 20,
  pachees: 25, pachchis: 25, tees: 30, thirty: 30, chalis: 40, chaalis: 40, forty: 40, pachas: 50, pachaas: 50, fifty: 50,
  saath: 60, sixty: 60, sattar: 70, seventy: 70, assi: 80, eighty: 80, nabbe: 90, ninety: 90,
};
const MULT: Record<string, number> = { sau: 100, so: 100, hundred: 100, hazaar: 1000, hazar: 1000, hajar: 1000, thousand: 1000, lakh: 100000, lac: 100000 };
const FRACT: Record<string, number> = { dedh: 1.5, derh: 1.5, dhai: 2.5, dhaai: 2.5, adhai: 2.5, half: 0.5, aadha: 0.5, adha: 0.5 };
const ADJ: Record<string, number> = { saade: 0.5, sade: 0.5, saadhe: 0.5, sava: 0.25, sawa: 0.25, paune: -0.25, pone: -0.25 };

/** Words after which "do" is the verb "give/do", not the number two. */
const DO_VERBS = new Set(["de", "bhej", "dila", "kar", "likh", "bata", "laga", "dikha", "rakh", "sun", "call", "chhod", "hata", "mat", "bol", "nikal", "dal", "daal", "jod", "bana", "le", "khol", "match", "pay"]);
const DO_STOP = new Set(["ki", "ka", "ke", "na", "ji", "aur", "and", "please", "plz", "yaar", "bhai", "abhi", "jaldi", "na", "naa", "is", "us", "hai"]);

function isNumWord(tok: string, prev: string | undefined, next: string | undefined): boolean {
  if (tok === "do") {
    if (prev && DO_VERBS.has(prev)) return false;
    if (!next || DO_STOP.has(next)) return false;
    return true;
  }
  if (tok === "so") return false; // too ambiguous in English
  return SMALL[tok] !== undefined || MULT[tok] !== undefined || FRACT[tok] !== undefined || ADJ[tok] !== undefined;
}

/** Replace runs of number words with digits: "saade teen sau ka udhaar" → "350 ka udhaar". */
export function wordsToDigits(text: string): string {
  const toks = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let i = 0;
  while (i < toks.length) {
    const lower = toks[i].toLowerCase();
    if (!isNumWord(lower, toks[i - 1]?.toLowerCase(), toks[i + 1]?.toLowerCase()) && !/^\d+(\.\d+)?$/.test(lower)) {
      out.push(toks[i]);
      i++;
      continue;
    }
    // Collect a run of number words / digits.
    const run: string[] = [];
    let j = i;
    while (j < toks.length) {
      const w = toks[j].toLowerCase();
      if (/^\d+(\.\d+)?$/.test(w) || isNumWord(w, toks[j - 1]?.toLowerCase(), toks[j + 1]?.toLowerCase())) { run.push(w); j++; }
      else break;
    }
    const value = evalNumber(run);
    if (value == null) { out.push(toks[i]); i++; continue; }
    out.push(String(value));
    i = j;
  }
  return out.join(" ");
}

function evalNumber(run: string[]): number | null {
  if (!run.length) return null;
  // "two fifty" / "do pachas" → 250 (only when the first is a single digit and the second is a tens word).
  if (run.length === 2 && SMALL[run[0]] !== undefined && SMALL[run[0]] < 10 && SMALL[run[1]] !== undefined && SMALL[run[1]] >= 10) {
    return SMALL[run[0]] * 100 + SMALL[run[1]];
  }
  let total = 0;
  let current = 0;
  let adj = 0;
  let any = false;
  for (const w of run) {
    if (/^\d+(\.\d+)?$/.test(w)) { current += Number(w); any = true; continue; }
    if (ADJ[w] !== undefined) { adj = ADJ[w]; continue; }
    if (FRACT[w] !== undefined) { current += FRACT[w]; any = true; continue; }
    if (SMALL[w] !== undefined) { current += SMALL[w] + adj; adj = 0; any = true; continue; }
    if (MULT[w] !== undefined) {
      const m = MULT[w];
      const base = current || 1;
      if (m >= 1000) { total += base * m; current = 0; } else { current = base * m; }
      any = true;
    }
  }
  return any ? Math.round((total + current) * 100) / 100 : null;
}

/** Lowercase Roman text with ASCII digits and number words turned into digits. */
export function normalise(text: string): string {
  let t = indicDigitsToAscii(text);
  if (/[ऀ-ॿ]/.test(t)) t = translitDevanagari(t);
  t = t.toLowerCase()
    .replace(/₹\s*/g, " ")
    .replace(/\brs\.?\s*/g, " ")
    .replace(/(\d),(\d)/g, "$1$2")
    .replace(/(\d+)\s*k\b/g, (_, n) => String(Number(n) * 1000))
    .replace(/[“”"'`]/g, "")
    .replace(/([a-z])-([a-z])/g, "$1$2")
    .replace(/[?!।|]/g, " ")
    .replace(/\s*,\s*/g, " , ")
    .replace(/(\d)\s*(kg|kilo|ltr|l|litre|liter)\b/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
  t = t.replace(/\.(\s|$)/g, " ").trim();
  return wordsToDigits(t);
}
