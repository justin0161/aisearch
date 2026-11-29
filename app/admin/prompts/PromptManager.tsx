"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { PromptTemplate } from "@/lib/types";
import { deletePrompt, reorderPrompts, savePrompt, testPrompt, type PromptInput } from "./actions";

const EMPTY: PromptInput = {
  slug: "",
  name: "",
  category: "Discovery",
  template_text: "",
  is_free_preview: false,
  is_active: true,
  sort_order: 99,
};

type TestResult = Awaited<ReturnType<typeof testPrompt>>;

function Editor({ value, onDone }: { value: PromptInput; onDone: () => void }) {
  const router = useRouter();
  const [p, setP] = useState<PromptInput>(value);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<TestResult | null>(null);
  const [vars, setVars] = useState({ brand: "Acme", domain: "acme.com", competitor: "Globex", category: "project management software" });

  const set = <K extends keyof PromptInput>(k: K, v: PromptInput[K]) => setP((s) => ({ ...s, [k]: v }));

  return (
    <div className="space-y-3 rounded-xl bg-mist p-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label className="label">Name</label>
          <input className="input" value={p.name} onChange={(e) => set("name", e.target.value)} />
        </div>
        <div>
          <label className="label">Slug</label>
          <input className="input" value={p.slug} onChange={(e) => set("slug", e.target.value)} placeholder="best-in-category" />
        </div>
        <div>
          <label className="label">Category</label>
          <input className="input" value={p.category} onChange={(e) => set("category", e.target.value)} />
        </div>
      </div>
      <div>
        <label className="label">Prompt template</label>
        <textarea className="input" rows={3} value={p.template_text} onChange={(e) => set("template_text", e.target.value)} />
      </div>
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={p.is_active} onChange={(e) => set("is_active", e.target.checked)} /> Active
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={p.is_free_preview} onChange={(e) => set("is_free_preview", e.target.checked)} /> Free preview (shown before signup)
        </label>
        <label className="flex items-center gap-2">
          Order <input type="number" className="input w-20 py-1" value={p.sort_order} onChange={(e) => set("sort_order", Number(e.target.value))} />
        </label>
      </div>

      <details className="rounded-lg border border-line bg-white p-3">
        <summary className="cursor-pointer text-sm font-semibold">Test this prompt</summary>
        <div className="mt-3 grid gap-2 sm:grid-cols-4">
          {(Object.keys(vars) as (keyof typeof vars)[]).map((k) => (
            <input key={k} className="input py-1.5" value={vars[k]} onChange={(e) => setVars({ ...vars, [k]: e.target.value })} aria-label={k} placeholder={k} />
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
              setTest(await testPrompt(p.template_text, vars));
            } catch (e) {
              setError(e instanceof Error ? e.message : "Test failed");
            } finally {
              setTesting(false);
            }
          }}
        >
          {testing ? "Running…" : "Run test"}
        </button>
        {test && (
          <div className="mt-3 space-y-3 text-sm">
            <p className="text-ink-soft">
              <b>Rendered:</b> {test.rendered}
            </p>
            {test.answers.map((a) => (
              <div key={a.provider} className="rounded-lg bg-mist p-3">
                <div className="mb-1 text-xs font-semibold uppercase text-brand">{a.provider}</div>
                <p className="whitespace-pre-wrap">{a.text}</p>
                {!!a.citations.length && <p className="mt-2 text-xs text-ink-soft">Sources: {a.citations.join(", ")}</p>}
              </div>
            ))}
          </div>
        )}
      </details>

      {error && <p className="text-sm text-bad">{error}</p>}
      <div className="flex gap-2">
        <button
          className="btn-primary"
          disabled={pending}
          onClick={() =>
            start(async () => {
              try {
                await savePrompt(p);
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

export default function PromptManager({ initial }: { initial: PromptTemplate[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<string | null>(null);
  const [, start] = useTransition();
  const rows = initial;

  const move = (i: number, dir: -1 | 1) => {
    const ids = rows.map((r) => r.id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    start(async () => {
      await reorderPrompts(ids);
      router.refresh();
    });
  };

  const toggle = (r: PromptTemplate, field: "is_active" | "is_free_preview") =>
    start(async () => {
      await savePrompt({ ...r, [field]: !r[field] });
      router.refresh();
    });

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button className="btn-primary" onClick={() => setEditing("new")}>＋ New prompt</button>
      </div>
      {editing === "new" && <Editor value={EMPTY} onDone={() => setEditing(null)} />}
      {rows.map((r, i) => (
        <div key={r.id} className="card p-4">
          {editing === r.id ? (
            <Editor value={r} onDone={() => setEditing(null)} />
          ) : (
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-ink-soft">#{r.sort_order}</span>
                  <span className="font-semibold">{r.name}</span>
                  <span className="pill bg-mist text-ink-soft">{r.category}</span>
                  {r.is_free_preview && <span className="pill bg-green-50 text-good">free preview</span>}
                  {!r.is_active && <span className="pill bg-red-50 text-bad">inactive</span>}
                </div>
                <p className="mt-1 text-sm text-ink-soft">{r.template_text}</p>
                <p className="mt-1 font-mono text-xs text-slate-400">{r.slug}</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button className="btn-ghost px-2 py-1" onClick={() => move(i, -1)} aria-label="Move up">↑</button>
                <button className="btn-ghost px-2 py-1" onClick={() => move(i, 1)} aria-label="Move down">↓</button>
                <button className="btn-ghost px-2 py-1 text-xs" onClick={() => toggle(r, "is_free_preview")}>
                  {r.is_free_preview ? "Lock" : "Make free"}
                </button>
                <button className="btn-ghost px-2 py-1 text-xs" onClick={() => toggle(r, "is_active")}>
                  {r.is_active ? "Disable" : "Enable"}
                </button>
                <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setEditing(r.id)}>Edit</button>
                <button
                  className="btn-ghost px-2 py-1 text-xs text-bad"
                  onClick={() => {
                    if (confirm(`Delete "${r.name}"?`)) start(async () => { await deletePrompt(r.id); router.refresh(); });
                  }}
                >
                  Delete
                </button>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
