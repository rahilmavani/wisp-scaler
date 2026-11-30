"use client";

import { useState } from "react";
import { inr, inrShort } from "@/lib/money";

/** Small SVG charts sized for a phone screen. Tap a bar to see its exact value. */

export function Bars({ points, height = 140, highlightLast = true }: { points: { label: string; value: number }[]; height?: number; highlightLast?: boolean }) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...points.map((p) => p.value));
  const n = points.length;
  const W = 340;
  const gap = n > 40 ? 1 : n > 14 ? 2 : 6;
  const bw = (W - gap * (n - 1)) / n;
  const shown = active ?? (highlightLast ? n - 1 : null);
  const step = n > 40 ? 15 : n > 14 ? 5 : 1;
  return (
    <div>
      <div className="mb-1 flex h-5 items-baseline justify-between text-xs text-muted">
        {shown != null ? (
          <>
            <span>{points[shown].label}</span>
            <span className="tabular font-semibold text-ink">{inr(points[shown].value)}</span>
          </>
        ) : <span />}
      </div>
      <svg viewBox={`0 0 ${W} ${height + 18}`} className="w-full" role="img" aria-label="Sales chart">
        {[0.5, 1].map((f) => (
          <g key={f}>
            <line x1={0} x2={W} y1={height - height * f} y2={height - height * f} stroke="var(--line)" strokeDasharray="3 4" />
            <text x={W} y={height - height * f - 3} textAnchor="end" fontSize="9" fill="var(--muted)">{inrShort(max * f)}</text>
          </g>
        ))}
        {points.map((p, i) => {
          const h = Math.max(2, (p.value / max) * (height - 4));
          const x = i * (bw + gap);
          return (
            <g key={i} onMouseEnter={() => setActive(i)} onClick={() => setActive(i)} style={{ cursor: "pointer" }}>
              <rect x={x} y={0} width={bw + gap} height={height} fill="transparent" />
              <rect x={x} y={height - h} width={bw} height={h} rx={Math.min(3, bw / 2)} fill={i === shown ? "var(--brand)" : "#9cc9bd"} />
              {i % step === (n - 1) % step && n <= 31 ? (
                <text x={x + bw / 2} y={height + 13} textAnchor="middle" fontSize="9" fill="var(--muted)">{p.label.split(" ")[0]}</text>
              ) : null}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function HourBars({ points }: { points: { hour: number; total_paise: number }[] }) {
  const max = Math.max(1, ...points.map((p) => p.total_paise));
  const top = [...points].sort((a, b) => b.total_paise - a.total_paise).slice(0, 2).map((p) => p.hour);
  const fmt = (h: number) => `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;
  return (
    <div>
      <div className="flex h-24 items-end gap-[3px]">
        {points.map((p) => (
          <div key={p.hour} className="flex h-full flex-1 flex-col items-center justify-end" title={`${fmt(p.hour)}: ${inr(p.total_paise)} avg`}>
            <div className="w-full rounded-t-[3px]" style={{ height: `${Math.max(4, (p.total_paise / max) * 100)}%`, background: top.includes(p.hour) ? "var(--accent)" : "#cfe3dc" }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-muted">
        <span>{fmt(points[0]?.hour ?? 6)}</span><span>12pm</span><span>{fmt(points[points.length - 1]?.hour ?? 22)}</span>
      </div>
      <div className="mt-2 text-xs text-muted">
        Busiest: <span className="font-semibold text-ink">{top.sort((a, b) => a - b).map(fmt).join(" and ")}</span>
      </div>
    </div>
  );
}
