import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { PromptTemplate } from "@/lib/types";
import PromptManager from "./PromptManager";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function AdminPrompts() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!profile?.is_admin) {
    return (
      <main className="mx-auto max-w-xl px-4 py-20 text-center">
        <h1 className="text-2xl font-bold">Admins only</h1>
        <p className="mt-2 text-ink-soft">Your account doesn&apos;t have admin access to the prompt manager.</p>
      </main>
    );
  }
  const { data } = await supabase.from("prompt_templates").select("*").order("sort_order");
  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="text-2xl font-bold">Prompt Manager</h1>
      <p className="mb-6 text-sm text-ink-soft">
        Every scan loads these live from Supabase. Variables: <code>{"{{brand}}"}</code> <code>{"{{domain}}"}</code>{" "}
        <code>{"{{competitor}}"}</code> <code>{"{{category}}"}</code>
      </p>
      <PromptManager initial={(data ?? []) as PromptTemplate[]} />
    </main>
  );
}
