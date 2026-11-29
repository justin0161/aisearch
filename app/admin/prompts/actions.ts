"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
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

export interface PromptInput {
  id?: string;
  slug: string;
  name: string;
  category: string;
  template_text: string;
  is_free_preview: boolean;
  is_active: boolean;
  sort_order: number;
}

function clean(p: PromptInput) {
  const slug = p.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "");
  if (!slug || !p.name.trim() || !p.template_text.trim()) throw new Error("Slug, name and prompt text are required");
  return {
    slug,
    name: p.name.trim(),
    category: p.category.trim() || "General",
    template_text: p.template_text.trim(),
    is_free_preview: p.is_free_preview,
    is_active: p.is_active,
    sort_order: Number.isFinite(p.sort_order) ? p.sort_order : 0,
  };
}

export async function savePrompt(p: PromptInput) {
  const db = await requireAdmin();
  const row = clean(p);
  const { error } = p.id
    ? await db.from("prompt_templates").update(row).eq("id", p.id)
    : await db.from("prompt_templates").insert(row);
  if (error) throw new Error(error.message);
  revalidatePath("/admin/prompts");
}

export async function deletePrompt(id: string) {
  const db = await requireAdmin();
  const { error } = await db.from("prompt_templates").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/admin/prompts");
}

export async function reorderPrompts(ids: string[]) {
  const db = await requireAdmin();
  await Promise.all(ids.map((id, i) => db.from("prompt_templates").update({ sort_order: i + 1 }).eq("id", id)));
  revalidatePath("/admin/prompts");
}

export async function testPrompt(template: string, vars: { brand: string; domain: string; competitor: string; category: string }) {
  await requireAdmin();
  const ctx: PromptContext = {
    brand: vars.brand,
    domain: vars.domain,
    competitor: vars.competitor,
    competitorDomain: `${vars.competitor.toLowerCase().replace(/\s+/g, "")}.com`,
    category: vars.category,
  };
  const rendered = renderPrompt(template, ctx);
  const providers = enabledProviders();
  if (!providers.length) {
    const a = demoAnswer(rendered, ctx);
    return { rendered, answers: [{ provider: "demo", text: a.text, citations: a.citations.map((c) => c.domain) }] };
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
        ? { provider: s.value.provider, text: s.value.text, citations: s.value.citations.map((c) => c.domain) }
        : { provider: providers[i].id, text: `Error: ${String(s.reason?.message ?? s.reason)}`, citations: [] },
    ),
  };
}
