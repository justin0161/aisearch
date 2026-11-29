"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { PublicAudit } from "@/lib/types";
import StoreReport from "@/components/StoreReport";
import { PlatformBadge } from "@/components/ui";

const STEPS = [
  { text: "Reading your store, products & robots.txt", platform: null },
  { text: "Checking product data, reviews & policies", platform: null },
  { text: "Asking ChatGPT what shoppers ask", platform: "openai" },
  { text: "Asking Perplexity", platform: "perplexity" },
  { text: "Asking Gemini", platform: "gemini" },
  { text: "Asking Claude", platform: "claude" },
  { text: "Finding your competitors & citation gaps", platform: null },
  { text: "Building your action plan", platform: null },
];

const STORAGE_KEY = "aisearch:last-scan";

export default function Scanner({ signedIn = false, compact = false }: { signedIn?: boolean; compact?: boolean }) {
  const router = useRouter();
  const [domain, setDomain] = useState("");
  const [competitor, setCompetitor] = useState("");
  const [showCompetitor, setShowCompetitor] = useState(false);
  const [running, setRunning] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<PublicAudit | null>(null);
  const [claim, setClaim] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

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

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setRunning(true);
    setReport(null);
    setStep(0);
    timer.current = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 2600);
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
      setStep(STEPS.length);
      await load(body.id, body.sessionToken);
      setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scan failed");
    } finally {
      if (timer.current) clearInterval(timer.current);
      setRunning(false);
    }
  }

  return (
    <div>
      <form onSubmit={submit} className={`card mx-auto max-w-2xl text-left ${compact ? "p-3" : "p-3 shadow-2xl shadow-brand/15"}`}>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft">🛍️</span>
            <input
              id="domain"
              className="input h-14 pl-11 text-base"
              placeholder="yourstore.com"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              required
              autoComplete="url"
              aria-label="Your store's web address"
            />
          </div>
          <button className="btn-primary h-14 px-7 text-base" disabled={running}>
            {running ? "Scanning…" : "Scan my store →"}
          </button>
        </div>
        {showCompetitor && (
          <input
            className="input mt-2"
            placeholder="competitor.com (optional — we find them automatically)"
            value={competitor}
            onChange={(e) => setCompetitor(e.target.value)}
            aria-label="Competitor web address"
          />
        )}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-ink-soft">
          <span>Free · no signup · ChatGPT, Perplexity, Gemini & Claude</span>
          <button type="button" className="font-medium hover:text-brand" onClick={() => setShowCompetitor(!showCompetitor)}>
            {showCompetitor ? "Auto-detect competitors" : "+ Compare with a specific competitor"}
          </button>
        </div>
        {error && <p className="mt-2 px-1 text-sm text-bad">{error}</p>}
      </form>

      {running && (
        <div className="card mx-auto mt-6 max-w-2xl p-6 text-left">
          <div className="mb-1 flex items-center justify-between text-sm">
            <span className="font-semibold">Scanning {domain}…</span>
            <span className="text-ink-soft">{Math.min(99, Math.round(((step + 1) / STEPS.length) * 100))}%</span>
          </div>
          <div className="mb-4 h-2 overflow-hidden rounded-full bg-mist">
            <div className="h-full rounded-full bg-gradient-to-r from-brand to-violet-400 transition-all duration-700" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
          </div>
          <ol className="space-y-2.5 text-sm">
            {STEPS.map((s, i) => (
              <li key={s.text} className={`flex items-center gap-2.5 transition ${i > step ? "opacity-40" : ""}`}>
                {s.platform ? (
                  <PlatformBadge id={s.platform} size={20} />
                ) : (
                  <span className={`grid h-5 w-5 place-items-center rounded-full text-[10px] ${i < step ? "bg-good text-white" : i === step ? "shimmer text-brand" : "bg-mist"}`}>{i < step ? "✓" : ""}</span>
                )}
                <span className={i === step ? "font-semibold" : ""}>{s.text}</span>
                {i < step && <span className="text-xs text-good">done</span>}
              </li>
            ))}
          </ol>
        </div>
      )}

      {report && !running && (
        <div ref={resultsRef} className="mx-auto mt-10 max-w-6xl scroll-mt-20 text-left">
          <StoreReport data={report} claim={claim} />
        </div>
      )}
    </div>
  );
}
