/** Indian rupee formatting: ₹1,23,456 (lakh grouping). Amounts are integer paise. */

export function rupees(paise: number): number {
  return Math.round(paise) / 100;
}

export function inr(paise: number, opts: { paise?: boolean } = {}): string {
  const neg = paise < 0;
  // Big amounts read as whole rupees (₹9,916, not ₹9,915.50); small rates keep paise (₹43.50).
  const big = Math.abs(paise) >= 100_000 && opts.paise === undefined;
  const abs = big ? Math.round(Math.abs(paise) / 100) * 100 : Math.abs(Math.round(paise));
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const s = String(whole);
  let grouped = s;
  if (s.length > 3) {
    const last3 = s.slice(-3);
    const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
    grouped = `${rest},${last3}`;
  }
  const showFrac = opts.paise ?? frac !== 0;
  return `${neg ? "-" : ""}₹${grouped}${showFrac ? "." + String(frac).padStart(2, "0") : ""}`;
}

/** Compact form for charts: ₹1.2L, ₹45k, ₹800. */
export function inrShort(paise: number): string {
  const r = rupees(paise);
  if (r >= 100000) return `₹${(r / 100000).toFixed(r >= 1000000 ? 0 : 1).replace(/\.0$/, "")}L`;
  if (r >= 1000) return `₹${(r / 1000).toFixed(r >= 10000 ? 0 : 1).replace(/\.0$/, "")}k`;
  return `₹${Math.round(r)}`;
}
