import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createAudit } from "@/lib/geo/audit";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Daily Vercel cron: re-scan every tracked store whose last scan is over 7 days old. */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = createAdminClient();
  const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const { data: sites } = await db
    .from("sites")
    .select("id, user_id, domain, category, competitors, last_scanned_at")
    .or(`last_scanned_at.is.null,last_scanned_at.lt.${cutoff}`)
    .order("last_scanned_at", { ascending: true, nullsFirst: true })
    .limit(6);

  const settled = await Promise.allSettled(
    (sites ?? []).map((s) =>
      createAudit({ domain: s.domain, competitorDomain: s.competitors?.[0] ?? "", category: s.category, userId: s.user_id, skipCache: true }),
    ),
  );
  return NextResponse.json({
    scanned: settled.filter((r) => r.status === "fulfilled").length,
    failed: settled.filter((r) => r.status === "rejected").length,
  });
}
