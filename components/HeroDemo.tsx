"use client";

import { useEffect, useState } from "react";
import { PlatformBadge } from "@/components/ui";

const DEMOS = [
  {
    provider: "openai",
    q: "Where's the best place to buy hiking boots online?",
    a: ["Northbeam Supply — huge range, free returns", "Trailhead Co — great reviews on Reddit", "Summit & Pine — best for wide feet"],
  },
  {
    provider: "perplexity",
    q: "Which skincare brands are worth buying in 2026?",
    a: ["Glowform — loved for sensitive skin", "Dewlab — clean ingredients", "Ritual Skin — best value sets"],
  },
  {
    provider: "gemini",
    q: "Best online store for a coffee lover's gift?",
    a: ["Roast Republic — subscription gifts", "Bean & Bloom — single-origin boxes", "Kettle House — brewing kits"],
  },
];

export default function HeroDemo() {
  const [i, setI] = useState(0);
  const [phase, setPhase] = useState<"typing" | "answer">("typing");
  useEffect(() => {
    setPhase("typing");
    const t1 = setTimeout(() => setPhase("answer"), 1300);
    const t2 = setTimeout(() => setI((n) => (n + 1) % DEMOS.length), 6200);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [i]);
  const d = DEMOS[i];

  return (
    <div className="float relative mx-auto w-full max-w-md">
      <div className="absolute -inset-4 rounded-[2rem] bg-gradient-to-tr from-violet-500/30 via-sky-400/20 to-pink-500/30 blur-2xl" aria-hidden />
      <div className="glow-border relative rounded-3xl border border-white/10 bg-[#0b0e1a]/90 p-5 text-left shadow-2xl backdrop-blur">
        <div className="mb-4 flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-red-400" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
          <span className="ml-2 text-xs font-medium text-ink-soft">A shopper asks AI…</span>
        </div>
        <div className="flex justify-end">
          <div key={`q${i}`} className="fade-up max-w-[85%] rounded-2xl rounded-br-md bg-white px-4 py-2.5 text-sm text-black">{d.q}</div>
        </div>
        <div className="mt-3 flex items-start gap-2.5">
          <PlatformBadge id={d.provider} size={30} />
          <div className="min-h-[124px] flex-1 rounded-2xl rounded-tl-md border border-line bg-panel px-4 py-3 text-sm shadow-sm">
            {phase === "typing" ? (
              <div className="dot-typing flex gap-1 pt-2 text-2xl leading-none text-slate-400"><span>•</span><span>•</span><span>•</span></div>
            ) : (
              <ol className="space-y-1.5">
                {d.a.map((line, k) => (
                  <li key={line} className={`fade-up delay-${k + 1} text-slate-300`}>
                    <b className="text-ink">{k + 1}. {line.split(" — ")[0]}</b> — {line.split(" — ")[1]}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
        {phase === "answer" && (
          <div className="fade-up delay-4 mt-4 flex items-center gap-3 rounded-2xl border border-rose-400/25 bg-rose-500/10 px-4 py-3">
            <span className="text-xl">😬</span>
            <div className="text-sm">
              <div className="font-bold text-rose-200">Your store wasn&apos;t mentioned</div>
              <div className="text-rose-300/80">Find out why, and how to fix it.</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
