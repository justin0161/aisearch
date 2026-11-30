"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { TableConfig } from "./config";
import { deleteRow, saveRow, testPrompt } from "./actions";

type Row = Record<string, unknown> & { id?: string };

function Editor({ cfg, tab, row, onDone }: { cfg: TableConfig; tab: string; row: Row; onDone: () => void }) {
  const router = useRouter();
  const [v, setV] = useState<Row>(row);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [test, setTest] = useState<{ rendered: string; answers: { provider: string; text: string }[] } | null>(null);
  const [testing, setTesting] = useState(false);
  const [vars, setVars] = useState({ brand: "Acme Outfitters", domain: "acmeoutfitters.com", competitor: "Northbeam Supply", category: "hiking boots" });

  return (
    <div className="space-y-3 rounded-xl bg-mist p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {cfg.fields.map((f) => (
          <div key={f.key} className={f.wide || f.type === "textarea" ? "sm:col-span-2" : ""}>
            {f.type === "bool" ? (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={Boolean(v[f.key])} onChange={(e) => setV({ ...v, [f.key]: e.target.checked })} />
                {f.label}
              </label>
            ) : (
              <>
                <label className="label">{f.label}</label>
                {f.type === "textarea" ? (
                  <textarea className="input" rows={4} value={String(v[f.key] ?? "").replace(/\\n/g, "\n")} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />
                ) : f.type === "select" ? (
                  <select className="input" value={String(v[f.key] ?? "")} onChange={(e) => setV({ ...v, [f.key]: e.target.value })}>
                    {f.options?.map((o) => (
                      <option key={o} value={o}>{o || "—"}</option>
                    ))}
                  </select>
                ) : (
                  <input className="input" type={f.type === "number" ? "number" : "text"} value={String(v[f.key] ?? "")} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />
                )}
              </>
            )}
          </div>
        ))}
      </div>

      {tab === "prompts" && (
        <details className="rounded-lg border border-line bg-panel p-3">
          <summary className="cursor-pointer text-sm font-semibold">Test this prompt live</summary>
          <div className="mt-3 grid gap-2 sm:grid-cols-4">
            {(Object.keys(vars) as (keyof typeof vars)[]).map((k) => (
              <input key={k} className="input py-1.5" value={vars[k]} aria-label={k} onChange={(e) => setVars({ ...vars, [k]: e.target.value })} />
            ))}
          </div>
          <button
            type="button"
            className="btn-ghost mt-3"
            disabled={testing}
            onClick={async () => {
              setTesting(true);
              setError(null);
              try {
                setTest(await testPrompt(String(v.template_text ?? ""), vars));
              } catch (e) {
                setError(e instanceof Error ? e.message : "Test failed");
              } finally {
                setTesting(false);
              }
            }}
          >
            {testing ? "Asking AI…" : "Run test"}
          </button>
          {test && (
            <div className="mt-3 space-y-2 text-sm">
              <p className="text-ink-soft"><b>Rendered:</b> {test.rendered}</p>
              {test.answers.map((a) => (
                <div key={a.provider} className="rounded-lg bg-mist p-3">
                  <div className="mb-1 text-xs font-bold uppercase text-brand">{a.provider}</div>
                  <p className="whitespace-pre-wrap">{a.text}</p>
                </div>
              ))}
            </div>
          )}
        </details>
      )}

      {error && <p className="text-sm text-bad">{error}</p>}
      <div className="flex gap-2">
        <button
          className="btn-primary"
          disabled={pending}
          onClick={() =>
            start(async () => {
              try {
                await saveRow(tab, row.id ?? null, v);
                router.refresh();
                onDone();
              } catch (e) {
                setError(e instanceof Error ? e.message : "Save failed");
              }
            })
          }
        >
          {pending ? "Saving…" : "Save"}
        </button>
        <button className="btn-ghost" onClick={onDone}>Cancel</button>
      </div>
    </div>
  );
}

export default function TableEditor({ tab, cfg, rows }: { tab: string; cfg: TableConfig; rows: Row[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<string | null>(null);
  const [, start] = useTransition();
  const [q, setQ] = useState("");
  const filtered = rows.filter((r) => JSON.stringify(r).toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <input className="input max-w-xs" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn-primary" onClick={() => setEditing("new")}>＋ Add new</button>
      </div>
      {editing === "new" && <Editor cfg={cfg} tab={tab} row={cfg.defaults} onDone={() => setEditing(null)} />}
      {filtered.map((r) => (
        <div key={r.id} className="card p-4">
          {editing === r.id ? (
            <Editor cfg={cfg} tab={tab} row={r} onDone={() => setEditing(null)} />
          ) : (
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{String(r[cfg.titleKey] ?? "")}</span>
                  {"category" in r && r.category ? <span className="pill bg-mist text-ink-soft">{String(r.category)}</span> : null}
                  {r.is_free_preview ? <span className="pill bg-emerald-500/100/10 text-good">free preview</span> : null}
                  {"impact" in r ? <span className="pill bg-brand-soft text-brand">+{String(r.impact)} pts</span> : null}
                  {r.is_active === false ? <span className="pill bg-rose-500/10 text-bad">inactive</span> : null}
                </div>
                <p className="mt-1 line-clamp-2 text-sm text-ink-soft">{String(r[cfg.subtitleKey] ?? "")}</p>
              </div>
              <div className="flex gap-1.5">
                <button className="btn-ghost px-3 py-1 text-xs" onClick={() => setEditing(r.id!)}>Edit</button>
                <button
                  className="btn-ghost px-3 py-1 text-xs"
                  onClick={() => start(async () => { await saveRow(tab, r.id!, { ...r, is_active: r.is_active === false }); router.refresh(); })}
                >
                  {r.is_active === false ? "Enable" : "Disable"}
                </button>
                <button
                  className="btn-ghost px-3 py-1 text-xs text-bad"
                  onClick={() => {
                    if (confirm("Delete this row?")) start(async () => { await deleteRow(tab, r.id!); router.refresh(); });
                  }}
                >
                  Delete
                </button>
              </div>
            </div>
          )}
        </div>
      ))}
      {!filtered.length && <p className="text-sm text-ink-soft">Nothing here yet.</p>}
    </div>
  );
}
