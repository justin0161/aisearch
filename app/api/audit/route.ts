import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAudit } from "@/lib/geo/audit";
import { normalizeDomain } from "@/lib/geo/domain";
import { encodePending, PENDING_COOKIE } from "@/lib/pending";

export const runtime = "nodejs";
export const maxDuration = 60;

// Best-effort per-instance limiter for anonymous scans.
const hits = new Map<string, number[]>();
function limited(key: string, max = 8, windowMs = 60 * 60 * 1000) {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  list.push(now);
  hits.set(key, list);
  return list.length > max;
}

export async function POST(req: NextRequest) {
  let body: { domain?: string; competitor?: string; category?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const domain = normalizeDomain(body.domain ?? "");
  const competitorRaw = (body.competitor ?? "").trim();
  const competitor = competitorRaw ? normalizeDomain(competitorRaw) : null;
  if (!domain) return NextResponse.json({ error: "Enter your store's web address, e.g. yourstore.com" }, { status: 400 });
  if (competitorRaw && !competitor) return NextResponse.json({ error: "That competitor address doesn't look right" }, { status: 400 });
  if (domain === competitor) return NextResponse.json({ error: "Your store and competitor must be different" }, { status: 400 });
  const category = (body.category ?? "").trim().slice(0, 60) || null;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "anon";
  if (!user && limited(ip)) {
    return NextResponse.json({ error: "Too many free scans from your network — sign up to keep scanning." }, { status: 429 });
  }

  try {
    const { id, sessionToken, cached } = await createAudit({
      domain,
      competitorDomain: competitor ?? "",
      category,
      userId: user?.id ?? null,
    });
    const res = NextResponse.json({ id, sessionToken, cached });
    res.cookies.set(PENDING_COOKIE, encodePending(id, sessionToken), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (e) {
    console.error("audit failed", e);
    return NextResponse.json({ error: "The scan failed. Please try again in a moment." }, { status: 500 });
  }
}
