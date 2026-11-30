"use client";

import { useCountUp, PlatformBadge, PLATFORMS } from "@/components/ui";

export function grade(score: number) {
  if (score >= 80) return { letter: "A", color: "#34d399", bg: "rgba(52,211,153,0.12)", word: "Excellent" };
  if (score >= 65) return { letter: "B", color: "#a3e635", bg: "rgba(163,230,53,0.12)", word: "Good" };
  if (score >= 50) return { letter: "C", color: "#fbbf24", bg: "rgba(251,191,36,0.12)", word: "Average" };
  if (score >= 30) return { letter: "D", color: "#fb923c", bg: "rgba(251,146,60,0.12)", word: "Weak" };
  return { letter: "F", color: "#fb7185", bg: "rgba(251,113,133,0.12)", word: "Invisible" };
}

/** Semicircle speedometer with a red→amber→green arc and animated needle. */
export function Gauge({ value, size = 260 }: { value: number; size?: number }) {
  const v = useCountUp(value, 1500);
  const w = size;
  const h = size * 0.62;
  const cx = w / 2;
  const cy = h - 10;
  const r = w / 2 - 22;
  const angle = Math.PI * (1 - v / 100);
  const nx = cx + (r - 34) * Math.cos(angle);
  const ny = cy - (r - 34) * Math.sin(angle);
  const arc = `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`;
  const g = grade(value);
  return (
    <svg width="100%" viewBox={`0 0 ${w} ${h + 62}`} style={{ maxWidth: w }} role="img" aria-label={`Score ${value} out of 100, grade ${g.letter}`}>
      <defs>
        <linearGradient id="gauge-grad" x1="0" x2="1">
          <stop offset="0%" stopColor="#ef4444" />
          <stop offset="45%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#10b981" />
        </linearGradient>
      </defs>
      <path d={arc} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="20" strokeLinecap="round" />
      <path d={arc} fill="none" stroke="url(#gauge-grad)" strokeWidth="20" strokeLinecap="round" strokeDasharray={`${(v / 100) * Math.PI * r} ${Math.PI * r}`} />
      <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="#f5f7fb" strokeWidth="5" strokeLinecap="round" />
      <circle cx={cx} cy={cy} r="10" fill="#f5f7fb" />
      <text x={cx} y={cy + 58} textAnchor="middle" fontSize={w * 0.19} fontWeight="800" fill="#f5f7fb">{v}<tspan fontSize={w * 0.07} fill="#94a3b8" fontWeight="600">/100</tspan></text>
      <text x={cx - r} y={cy + 2} dy="1em" textAnchor="middle" fontSize="11" fill="#94a3b8">0</text>
      <text x={cx + r} y={cy + 2} dy="1em" textAnchor="middle" fontSize="11" fill="#94a3b8">100</text>
    </svg>
  );
}

export function GradeBadge({ score, size = 64 }: { score: number; size?: number }) {
  const g = grade(score);
  return (
    <div className="grid shrink-0 place-items-center rounded-2xl font-black" style={{ width: size, height: size, background: g.bg, color: g.color, fontSize: size * 0.55 }}>
      {g.letter}
    </div>
  );
}

const AVATAR_COLORS = ["#6366f1", "#0ea5e9", "#f59e0b", "#10b981", "#ec4899", "#8b5cf6", "#14b8a6", "#f97316"];
export function Avatar({ name, you = false, size = 36 }: { name: string; you?: boolean; size?: number }) {
  const initials = name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-full font-bold text-white ${you ? "ring-4 ring-brand/25" : ""}`}
      style={{ width: size, height: size, fontSize: size * 0.38, background: you ? "linear-gradient(135deg,#8b5cf6,#38bdf8)" : AVATAR_COLORS[h % AVATAR_COLORS.length] }}
    >
      {initials}
    </span>
  );
}

/** Mini ring used on platform cards. */
export function MiniRing({ value, color, size = 64 }: { value: number; color: string; size?: number }) {
  const v = useCountUp(value, 1200);
  const s = 7;
  const r = size / 2 - s;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={s} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={s} strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      <text x="50%" y="50%" dy="0.35em" textAnchor="middle" fontSize={size * 0.28} fontWeight="800" fill="#f5f7fb">{v}</text>
    </svg>
  );
}

function highlight(text: string, names: { name: string; cls: string }[]) {
  const valid = names.filter((n) => n.name && n.name.length > 1);
  if (!valid.length) return text;
  const re = new RegExp(`(${valid.map((n) => n.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return text.split(re).map((part, i) => {
    const hit = valid.find((n) => n.name.toLowerCase() === part.toLowerCase());
    return hit ? <mark key={i} className={`rounded px-1 font-semibold ${hit.cls}`}>{part}</mark> : <span key={i}>{part}</span>;
  });
}

/** Chat-style "what shoppers see" card. */
export function AIChat({ provider, question, answer, brand, competitor, maxLines = 7 }: { provider: string; question: string; answer: string; brand: string; competitor?: string; maxLines?: number }) {
  const p = PLATFORMS[provider] ?? { label: provider, color: "#64748b" };
  const lines = answer.replace(/\*\*/g, "").split(/\n+/).filter(Boolean).slice(0, maxLines);
  const names = [{ name: brand, cls: "bg-violet-500/25 text-violet-200" }, ...(competitor ? [{ name: competitor, cls: "bg-rose-500/25 text-rose-200" }] : [])];
  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-md bg-white px-4 py-2.5 text-sm text-black shadow">{question}</div>
      </div>
      <div className="flex items-start gap-2.5">
        <PlatformBadge id={provider} size={30} />
        <div className="max-w-[90%] rounded-2xl rounded-tl-md border border-line bg-panel px-4 py-3 text-sm leading-relaxed text-slate-300 shadow-sm">
          <div className="mb-1 text-xs font-bold" style={{ color: p.color }}>{p.label}</div>
          {lines.map((l, i) => (
            <p key={i} className={/^\d+[.)]/.test(l) ? "pl-1" : "mb-1"}>{highlight(l.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1"), names)}</p>
          ))}
        </div>
      </div>
    </div>
  );
}
