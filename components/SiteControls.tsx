"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Scanner from "@/components/Scanner";

export function RescanButton({ siteId }: { siteId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col items-end">
      <button
        className="btn-primary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          const res = await fetch(`/api/sites/${siteId}/rescan`, { method: "POST" });
          const body = await res.json().catch(() => ({}));
          setBusy(false);
          if (!res.ok) return setError(body.error ?? "Rescan failed");
          router.refresh();
        }}
      >
        {busy ? (
          <>
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#0b0e1a]/40 border-t-white" /> Asking every AI…
          </>
        ) : (
          "↻ Rescan now"
        )}
      </button>
      {error && <span className="mt-1 text-xs text-bad">{error}</span>}
    </div>
  );
}

export function SiteSwitcher({ sites, current }: { sites: { id: string; domain: string }[]; current: string }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select className="input w-auto py-2 font-semibold" value={current} onChange={(e) => router.push(`/dashboard/${e.target.value}`)} aria-label="Choose store">
        {sites.map((s) => (
          <option key={s.id} value={s.id}>{s.domain}</option>
        ))}
      </select>
      <button className="btn-ghost py-2" onClick={() => setAdding(!adding)}>{adding ? "Close" : "＋ Add store"}</button>
      {adding && (
        <div className="w-full pt-2">
          <Scanner signedIn compact />
        </div>
      )}
    </div>
  );
}

export function SiteSettings({ siteId, category, competitors }: { siteId: string; category: string; competitors: string[] }) {
  const router = useRouter();
  const [cat, setCat] = useState(category);
  const [comp, setComp] = useState(competitors.join(", "));
  const [saved, setSaved] = useState(false);
  return (
    <details className="card-lg p-4">
      <summary className="cursor-pointer text-sm font-semibold">⚙ Settings: what you sell & competitors</summary>
      <form
        className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
        onSubmit={async (e) => {
          e.preventDefault();
          await fetch(`/api/sites/${siteId}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ category: cat, competitors: comp.split(/[,\s]+/).filter(Boolean) }),
          });
          setSaved(true);
          router.refresh();
          setTimeout(() => setSaved(false), 2000);
        }}
      >
        <div>
          <label className="label">What you sell</label>
          <input className="input" value={cat} onChange={(e) => setCat(e.target.value)} placeholder="e.g. hiking boots" />
        </div>
        <div>
          <label className="label">Main competitor(s)</label>
          <input className="input" value={comp} onChange={(e) => setComp(e.target.value)} placeholder="competitor.com" />
        </div>
        <button className="btn-ghost">{saved ? "Saved ✓" : "Save"}</button>
      </form>
      <p className="mt-2 text-xs text-ink-soft">Changes apply on your next scan. Leave competitor empty to let AI answers decide who your real competitor is.</p>
    </details>
  );
}
