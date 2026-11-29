import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { decodePending, PENDING_COOKIE } from "@/lib/pending";
import { afterClaim } from "@/lib/geo/audit";

export async function GET(req: NextRequest) {
  const { searchParams, origin } = new URL(req.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next");
  const supabase = await createClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(error.message)}`);
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(`${origin}/login?error=Sign-in%20failed`);

  // Claim the anonymous scan the visitor just ran, which unlocks it.
  const pending =
    decodePending(searchParams.get("claim")) ?? decodePending(req.cookies.get(PENDING_COOKIE)?.value);
  let target = next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
  if (pending) {
    const { data: claimed } = await supabase.rpc("claim_audit", {
      p_audit_id: pending.id,
      p_session_token: pending.token,
    });
    if (claimed) {
      try {
        await afterClaim(pending.id, user.id);
      } catch (e) {
        console.error("afterClaim failed", e);
      }
      target = `/dashboard?auditId=${pending.id}&welcome=1`;
    }
  }

  const res = NextResponse.redirect(`${origin}${target}`);
  res.cookies.delete(PENDING_COOKIE);
  return res;
}
