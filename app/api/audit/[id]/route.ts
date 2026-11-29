import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getPublicAudit } from "@/lib/geo/audit";
import { decodePending, PENDING_COOKIE } from "@/lib/pending";

export const runtime = "nodejs";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const pending = decodePending(req.cookies.get(PENDING_COOKIE)?.value);
  const token = req.headers.get("x-session-token") ?? (pending?.id === id ? pending.token : null);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const data = await getPublicAudit(id, { sessionToken: token, userId: user?.id ?? null });
  if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(data, { headers: { "cache-control": "no-store" } });
}
