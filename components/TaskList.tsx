"use client";

import { useState } from "react";
import type { SiteTask } from "@/lib/types";
import { Bar, Steps } from "@/components/ui";

export default function TaskList({ tasks: initial, compact = false }: { tasks: SiteTask[]; compact?: boolean }) {
  const [tasks, setTasks] = useState(initial);
  const [open, setOpen] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const active = tasks.filter((t) => t.status !== "dismissed");
  const done = active.filter((t) => t.status === "done");
  const todo = active.filter((t) => t.status === "todo").sort((a, b) => b.impact - a.impact);
  const pct = active.length ? Math.round((done.length / active.length) * 100) : 0;
  const pointsLeft = todo.reduce((s, t) => s + t.impact, 0);
  const list = showDone ? done : compact && !showAll ? todo.slice(0, 6) : todo;

  async function setStatus(id: string, status: SiteTask["status"]) {
    const prev = tasks;
    setTasks((ts) => ts.map((t) => (t.id === id ? { ...t, status, completed_at: status === "done" ? new Date().toISOString() : null } : t)));
    const res = await fetch(`/api/tasks/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status }) });
    if (!res.ok) setTasks(prev);
  }

  return (
    <section className="card-lg p-6" id="action-plan">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">Your fix list</h2>
          <p className="text-sm text-ink-soft">
            {todo.length ? `${todo.length} fixes left · up to +${pointsLeft} points available` : "All done — rescan to find your next wins."}
          </p>
        </div>
        <span className="text-2xl font-extrabold text-brand">{pct}%</span>
      </div>
      <div className="mt-3">
        <Bar value={pct} />
      </div>
      <div className="mt-4 flex gap-1.5 text-xs">
        <button className={`pill ${!showDone ? "bg-white text-black" : "bg-mist"}`} onClick={() => setShowDone(false)}>To do ({todo.length})</button>
        <button className={`pill ${showDone ? "bg-white text-black" : "bg-mist"}`} onClick={() => setShowDone(true)}>Done ({done.length})</button>
      </div>
      <div className="mt-3 space-y-2">
        {list.map((t) => (
          <div key={t.id} className={`rounded-xl border ${t.status === "done" ? "border-emerald-400/20 bg-emerald-500/100/5" : "border-line"}`}>
            <div className="flex items-center gap-3 p-3">
              <button
                aria-label={t.status === "done" ? "Mark as not done" : "Mark as done"}
                onClick={() => setStatus(t.id, t.status === "done" ? "todo" : "done")}
                className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 text-xs font-bold transition ${t.status === "done" ? "border-good bg-good text-white" : "border-slate-300 hover:border-brand"}`}
              >
                {t.status === "done" ? "✓" : ""}
              </button>
              <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(open === t.id ? null : t.id)}>
                <div className={`text-sm font-semibold ${t.status === "done" ? "text-ink-soft line-through" : ""}`}>{t.title}</div>
                <div className="text-xs text-ink-soft">{t.category} · {t.effort}</div>
              </button>
              <span className="pill shrink-0 bg-emerald-500/100/10 font-bold text-good">+{t.impact}</span>
            </div>
            {open === t.id && (
              <div className="space-y-3 border-t border-line p-4">
                <p className="text-sm text-ink-soft">{t.description}</p>
                <Steps text={t.how_to} />
                <div className="flex gap-2">
                  {t.status !== "done" && <button className="btn-primary py-1.5" onClick={() => setStatus(t.id, "done")}>Mark as done</button>}
                  {t.status === "todo" && <button className="btn-ghost py-1.5" onClick={() => setStatus(t.id, "dismissed")}>Not relevant</button>}
                </div>
              </div>
            )}
          </div>
        ))}
        {!list.length && <p className="py-4 text-center text-sm text-ink-soft">{showDone ? "Nothing completed yet — start with the biggest win." : "🎉 Nothing left to do."}</p>}
        {compact && !showDone && todo.length > 6 && (
          <button onClick={() => setShowAll(!showAll)} className="block w-full pt-1 text-center text-sm font-semibold text-brand">
            {showAll ? "Show fewer" : `See all ${todo.length} fixes ↓`}
          </button>
        )}
      </div>
    </section>
  );
}
