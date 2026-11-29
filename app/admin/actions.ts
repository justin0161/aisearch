"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { TABLES } from "./config";
import { renderPrompt } from "@/lib/geo/prompts";
import { demoAnswer, enabledProviders, type PromptContext } from "@/lib/geo/providers";

async function requireAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in");
  const { data } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!data?.is_admin) throw new Error("Admins only");
  return supabase;
}

function sanitize(tab: string, row: Record<string, unknown>) {
  const cfg = TABLES[tab];
  if (!cfg) throw new Error("Unknown table");
  const out: Record<string, unknown> = {};
  for (const f of cfg.fields) {
    let v = row[f.key];
    if (f.type === "number") v = Number(v) || 0;
    else if (f.type === "bool") v = Boolean(v);
    else v = typeof v === "string" ? v.trim() : "";
    if (f.key === "slug" || f.key === "domain") v = String(v).toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[^a-z0-9.-]+/g, "-").replace(/^-|-$/g, "");
    if ((f.key === "platform" || f.key === "link_url") && v === "") v = null;
    out[f.key] = v;
  }
  if (!out[cfg.titleKey]) throw new Error(`${cfg.titleKey} is required`);
  return { cfg, out };
}

export async function saveRow(tab: string, id: string | null, row: Record<string, unknown>) {
  const db = await requireAdmin();
  const { cfg, out } = sanitize(tab, row);
  const { error } = id ? await db.from(cfg.table).update(out).eq("id", id) : await db.from(cfg.table).insert(out);
  if (error) throw new Error(error.message);
  revalidatePath("/admin");
}

export async function deleteRow(tab: string, id: string) {
  const db = await requireAdmin();
  const cfg = TABLES[tab];
  if (!cfg) throw new Error("Unknown table");
  const { error } = await db.from(cfg.table).delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/admin");
}

export async function testPrompt(template: string, vars: { brand: string; domain: string; competitor: string; category: string }) {
  await requireAdmin();
  const ctx: PromptContext = { ...vars, competitorDomain: "" };
  const rendered = renderPrompt(template, ctx);
  const providers = enabledProviders();
  if (!providers.length) {
    const a = demoAnswer(rendered, ctx, "openai");
    return { rendered, answers: [{ provider: "demo (no AI keys set)", text: a.text }] };
  }
  const settled = await Promise.allSettled(
    providers.map(async (p) => {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 15_000);
      try {
        return await p.run(rendered, controller.signal);
      } finally {
        clearTimeout(t);
      }
    }),
  );
  return {
    rendered,
    answers: settled.map((s, i) =>
      s.status === "fulfilled"
        ? { provider: providers[i].label, text: s.value.text }
        : { provider: providers[i].label, text: `Error: ${String(s.reason?.message ?? s.reason)}` },
    ),
  };
}
