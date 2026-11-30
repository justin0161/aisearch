"use client";

import { useEffect, useState } from "react";

export const PLATFORMS: Record<string, { label: string; color: string; initial: string }> = {
  openai: { label: "ChatGPT", color: "#10a37f", initial: "C" },
  perplexity: { label: "Perplexity", color: "#1a7f99", initial: "P" },
  gemini: { label: "Gemini", color: "#4285f4", initial: "G" },
  claude: { label: "Claude", color: "#d97757", initial: "A" },
};

export function PlatformBadge({ id, size = 28 }: { id: string; size?: number }) {
  const p = PLATFORMS[id] ?? { label: id, color: "#64748b", initial: id[0]?.toUpperCase() ?? "?" };
  return (
    <span
      className="grid shrink-0 place-items-center rounded-lg font-bold text-white"
      style={{ width: size, height: size, background: p.color, fontSize: size * 0.45 }}
      aria-hidden
    >
      {p.initial}
    </span>
  );
}

export function useCountUp(target: number, ms = 1200) {
  const [n, setN] = useState(0);
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      setN(Math.round(target * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return n;
}

export function scoreTone(n: number) {
  if (n >= 70) return { text: "text-good", stroke: "#34d399", label: "Strong" };
  if (n >= 40) return { text: "text-warn", stroke: "#fbbf24", label: "Fair" };
  return { text: "text-bad", stroke: "#fb7185", label: "Low" };
}

export function ScoreRing({ value, size = 168, label, animate = true }: { value: number; size?: number; label?: string; animate?: boolean }) {
  const shown = useCountUp(animate ? value : 0, 1400);
  const v = animate ? shown : value;
  const stroke = size / 13;
  const r = size / 2 - stroke;
  const c = 2 * Math.PI * r;
  const tone = scoreTone(value);
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${label ?? "Score"} ${value} out of 100`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={tone.stroke}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${(v / 100) * c} ${c}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text x="50%" y="50%" dy="0.1em" textAnchor="middle" dominantBaseline="middle" fontSize={size * 0.3} fontWeight="800" fill="#f5f7fb">
        {v}
      </text>
      <text x="50%" y="50%" dy={size * 0.22} textAnchor="middle" fontSize={size * 0.08} fill="#64748b">
        / 100
      </text>
    </svg>
  );
}

export function Bar({ value, color = "#8b5cf6" }: { value: number; color?: string }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-mist">
      <div className="h-full rounded-full transition-all duration-1000" style={{ width: `${Math.max(2, Math.min(100, value))}%`, background: color }} />
    </div>
  );
}

export function Markdownish({ text }: { text: string }) {
  return (
    <div className="space-y-1.5 text-sm leading-relaxed text-slate-300">
      {text.split(/\n+/).map((line, i) => {
        const clean = line.replace(/^#+\s*/, "");
        const parts = clean.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g).map((p, j) => {
          if (p.startsWith("**") && p.endsWith("**")) return <strong key={j} className="text-ink">{p.slice(2, -2)}</strong>;
          const link = p.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
          if (link) return <span key={j} className="text-brand">{link[1]}</span>;
          return p;
        });
        return <p key={i}>{parts}</p>;
      })}
    </div>
  );
}

export function Steps({ text }: { text: string }) {
  const steps = text.replace(/\\n/g, "\n").split(/\n+/).map((s) => s.replace(/^\d+[.)]\s*/, "").trim()).filter(Boolean);
  return (
    <ol className="space-y-1.5 text-sm text-slate-300">
      {steps.map((s, i) => (
        <li key={i} className="flex gap-2">
          <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand-soft text-[11px] font-bold text-brand">{i + 1}</span>
          <span>{s}</span>
        </li>
      ))}
    </ol>
  );
}

export function LockOverlay({ label = "Free with signup" }: { label?: string }) {
  return (
    <div className="absolute inset-0 grid place-items-center bg-black/40">
      <span className="pill bg-white px-3 py-1 text-black">🔒 {label}</span>
    </div>
  );
}
