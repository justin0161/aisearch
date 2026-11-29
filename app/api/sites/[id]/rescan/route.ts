import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAudit } from "@/lib/geo/audit";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const { data: site } = await supabase.from("sites").select("*").eq("id", id).maybeSingle();
  if (!site) return NextResponse.json({ error: "Store not found" }, { status: 404 });
  try {
    const { id: auditId } = await createAudit({
      domain: site.domain,
      competitorDomain: site.competitors?.[0] ?? "",
      category: site.category,
      userId: user.id,
      skipCache: true,
    });
    return NextResponse.json({ auditId });
  } catch (e) {
    console.error("rescan failed", e);
    return NextResponse.json({ error: "Rescan failed — please try again shortly." }, { status: 500 });
  }
}
