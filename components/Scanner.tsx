"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { PublicAudit } from "@/lib/types";
import AuditReport from "@/components/AuditReport";

const STEPS = [
  "Crawling your homepage & robots.txt",
  "Checking GPTBot, PerplexityBot, ClaudeBot & Google-Extended access",
  "Asking AI engines 10 real buyer questions",
  "Scoring brand vs competitor mentions",
  "Mapping citation gaps & drafting your llms.txt",
];

const STORAGE_KEY = "aisearch:last-scan";

export default function Scanner({ signedIn = false }: { signedIn?: boolean }) {
  const router = useRouter();
  const [domain, setDomain] = useState("");
  const [competitor, setCompetitor] = useState("");
  const [category, setCategory] = useState("");
  const [showCategory, setShowCategory] = useState(false);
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

  // Restore the last anonymous scan after a reload.
  useEffect(() => {
    if (signedIn) return;
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
      if (saved?.id && saved?.token) load(saved.id, saved.token);
    } catch {
      /* ignore */
    }
  }, [signedIn]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setRunning(true);
    setReport(null);
    setStep(0);
    timer.current = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 2200);
    try {
      const res = await fetch("/api/audit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ domain, competitor, category: showCategory ? category : "" }),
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
        /* ignore */
      }
      setStep(STEPS.length);
      await load(body.id, body.sessionToken);
      setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scan failed");
    } finally {
      if (timer.current) clearInterval(timer.current);
      setRunning(false);
    }
  }

  return (
    <div>
      <form onSubmit={submit} className="card mx-auto max-w-3xl p-4 text-left shadow-xl shadow-brand/10 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div>
            <label className="label" htmlFor="domain">Your website</label>
            <input id="domain" className="input" placeholder="yourbrand.com" value={domain} onChange={(e) => setDomain(e.target.value)} required autoComplete="url" />
          </div>
          <div>
            <label className="label" htmlFor="competitor">Top competitor</label>
            <input id="competitor" className="input" placeholder="competitor.com" value={competitor} onChange={(e) => setCompetitor(e.target.value)} required />
          </div>
          <button className="btn-primary h-[42px] px-6" disabled={running}>
            {running ? "Scanning…" : "Run free scan →"}
          </button>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-soft">
          <span>No login · results in ~20 seconds · ChatGPT, Perplexity & Gemini</span>
          <button type="button" className="underline-offset-2 hover:underline" onClick={() => setShowCategory(!showCategory)}>
            {showCategory ? "Auto-detect category" : "Set category manually"}
          </button>
        </div>
        {showCategory && (
          <input className="input mt-3" placeholder="e.g. project management software" value={category} onChange={(e) => setCategory(e.target.value)} />
        )}
        {error && <p className="mt-3 text-sm text-bad">{error}</p>}
      </form>

      {running && (
        <div className="card mx-auto mt-6 max-w-3xl p-5 text-left">
          <div className="mb-3 h-2 overflow-hidden rounded-full bg-mist">
            <div className="h-full rounded-full bg-brand transition-all duration-700" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
          </div>
          <ol className="space-y-2 text-sm">
            {STEPS.map((s, i) => (
              <li key={s} className={`flex items-center gap-2 ${i > step ? "text-slate-400" : ""}`}>
                <span className={`grid h-5 w-5 place-items-center rounded-full text-[10px] ${i < step ? "bg-good text-white" : i === step ? "shimmer text-brand" : "bg-mist"}`}>
                  {i < step ? "✓" : i + 1}
                </span>
                {s}
              </li>
            ))}
          </ol>
        </div>
      )}

      {report && !running && (
        <div ref={resultsRef} className="mx-auto mt-10 max-w-5xl scroll-mt-20 text-left">
          <AuditReport data={report} claim={claim} />
        </div>
      )}
    </div>
  );
}
