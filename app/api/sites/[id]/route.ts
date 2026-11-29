import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { normalizeDomain } from "@/lib/geo/domain";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { category?: string; competitors?: string[]; name?: string };
  const patch: Record<string, unknown> = {};
  if (typeof body.category === "string") patch.category = body.category.trim().slice(0, 60) || null;
  if (typeof body.name === "string") patch.name = body.name.trim().slice(0, 60) || null;
  if (Array.isArray(body.competitors)) {
    patch.competitors = [...new Set(body.competitors.map((c) => normalizeDomain(String(c))).filter(Boolean))].slice(0, 5);
  }
  const supabase = await createClient();
  const { data, error } = await supabase.from("sites").update(patch).eq("id", id).select("*").maybeSingle();
  if (error || !data) return NextResponse.json({ error: error?.message ?? "Not found" }, { status: 404 });
  return NextResponse.json(data);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { error } = await supabase.from("sites").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
