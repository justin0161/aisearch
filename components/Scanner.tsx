"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import type { PublicAudit } from "@/lib/types";
import StoreReport from "@/components/StoreReport";
import { PlatformBadge } from "@/components/ui";

const STEPS = [
  "Visiting your store",
  "Checking your products & reviews",
  "Asking ChatGPT, Perplexity, Gemini & Claude",
  "Finding who AI recommends instead",
  "Building your game plan",
];
const ORBIT = ["openai", "perplexity", "gemini", "claude"];
const STORAGE_KEY = "aisearch:last-scan";

export default function Scanner({ signedIn = false, compact = false, onDark = false }: { signedIn?: boolean; compact?: boolean; onDark?: boolean }) {
  const router = useRouter();
  const [domain, setDomain] = useState("");
  const [competitor, setCompetitor] = useState("");
  const [showCompetitor, setShowCompetitor] = useState(false);
  const [running, setRunning] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<PublicAudit | null>(null);
  const [claim, setClaim] = useState<string | null>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => setSlot(document.getElementById("scan-results")), []);

  async function load(id: string, token: string) {
    const res = await fetch(`/api/audit/${id}`, { headers: { "x-session-token": token }, cache: "no-store" });
    if (!res.ok) return false;
    setReport(await res.json());
    setClaim(`${id}.${token}`);
    return true;
  }

  useEffect(() => {
    if (signedIn) return;
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
      if (saved?.id && saved?.token) load(saved.id, saved.token);
    } catch {
      /* storage unavailable */
    }
  }, [signedIn]);

  const scrollToResults = () =>
    setTimeout(() => document.getElementById("results-top")?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setRunning(true);
    setReport(null);
    setStep(0);
    timer.current = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 4500);
    try {
      const res = await fetch("/api/audit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ domain, competitor: showCompetitor ? competitor : "" }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Scan failed");
      if (signedIn) {
        router.push(`/dashboard?auditId=${body.id}`);
        router.refresh();
        return;
      }
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ id: body.id, token: body.sessionToken }));
      } catch {
        /* storage unavailable */
      }
      await load(body.id, body.sessionToken);
      scrollToResults();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scan failed");
    } finally {
      if (timer.current) clearInterval(timer.current);
      setRunning(false);
    }
  }

  const results = report && !running && (
    <div id="results-top" className="mx-auto max-w-6xl scroll-mt-16 py-10 text-left text-ink">
      <StoreReport data={report} claim={claim} />
    </div>
  );

  return (
    <div>
      <form onSubmit={submit} className={`mx-auto max-w-2xl rounded-2xl text-left ${onDark ? "glow-border bg-white/[0.04] p-2 backdrop-blur-xl" : compact ? "card p-2" : "card glow-border p-2"}`}>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-lg">🛍️</span>
            <input
              id="domain"
              className="h-14 w-full rounded-xl border border-white/10 bg-[#0b0e1a]/80 pl-12 pr-4 text-base text-ink outline-none ring-brand/30 placeholder:text-slate-500 focus:ring-4"
              placeholder="yourstore.com"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              required
              autoComplete="url"
              aria-label="Your store's web address"
            />
          </div>
          <button className="h-14 rounded-xl bg-white px-7 text-base font-bold text-black shadow-[0_8px_30px_-6px_rgba(255,255,255,0.45)] transition hover:brightness-110 disabled:opacity-70" disabled={running}>
            {running ? "Scanning…" : "Scan my store →"}
          </button>
        </div>
        {showCompetitor && (
          <input
            className="mt-2 h-11 w-full rounded-xl border border-white/10 bg-[#0b0e1a]/80 px-4 text-sm text-ink outline-none"
            placeholder="competitor.com (optional)"
            value={competitor}
            onChange={(e) => setCompetitor(e.target.value)}
            aria-label="Competitor web address"
          />
        )}
        <div className={`flex flex-wrap items-center justify-between gap-2 px-2 pb-1 pt-2 text-xs ${onDark ? "text-white/60" : "text-ink-soft"}`}>
          <span>✓ Free &nbsp;✓ No signup &nbsp;✓ 30 seconds</span>
          <button type="button" className="font-medium underline-offset-2 hover:underline" onClick={() => setShowCompetitor(!showCompetitor)}>
            {showCompetitor ? "Find competitors for me" : "+ Add a competitor"}
          </button>
        </div>
        {error && <p className="px-2 pb-2 text-sm font-medium text-red-400">{error}</p>}
      </form>

      {running && (
        <div className={`fade-up mx-auto mt-6 max-w-2xl rounded-3xl p-6 text-center ${onDark ? "bg-white/10 ring-1 ring-white/15 backdrop-blur" : "card-lg"}`}>
          <div className="relative mx-auto h-36 w-36">
            <div className="absolute inset-6 rounded-full bg-gradient-to-br from-brand to-violet-500 shadow-[0_0_60px_rgba(124,58,237,.6)]" />
            <div className="pulse-ring absolute inset-6 rounded-full bg-violet-400/40" />
            <div className="absolute inset-0 grid place-items-center text-3xl">🛍️</div>
            <div className="spin-slow absolute inset-0">
              {ORBIT.map((p, i) => {
                const a = (i / ORBIT.length) * 2 * Math.PI;
                return (
                  <span key={p} className="absolute" style={{ left: `calc(50% + ${Math.cos(a) * 64}px - 13px)`, top: `calc(50% + ${Math.sin(a) * 64}px - 13px)` }}>
                    <PlatformBadge id={p} size={26} />
                  </span>
                );
              })}
            </div>
          </div>
          <div className={`mt-4 text-lg font-bold ${onDark ? "text-white" : ""}`}>{STEPS[step]}…</div>
          <div className={`mt-1 text-sm ${onDark ? "text-white/60" : "text-ink-soft"}`}>Scanning {domain} · this takes about 30 seconds</div>
          <div className={`mx-auto mt-4 h-1.5 max-w-xs overflow-hidden rounded-full ${onDark ? "bg-white/15" : "bg-mist"}`}>
            <div className="h-full rounded-full bg-gradient-to-r from-sky-400 to-violet-500 transition-all duration-1000" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
          </div>
        </div>
      )}

      {results && (slot ? createPortal(results, slot) : results)}
    </div>
  );
}
