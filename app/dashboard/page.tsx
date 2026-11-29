import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getPublicAudit } from "@/lib/geo/audit";
import AuditReport from "@/components/AuditReport";
import Scanner from "@/components/Scanner";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ auditId?: string }> }) {
  const { auditId } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: profile }, { data: audits }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase
      .from("audits")
      .select("id, domain, competitor_domain, brand_score, competitor_score, created_at")
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  const selectedId = auditId && audits?.some((a) => a.id === auditId) ? auditId : audits?.[0]?.id;
  const data = selectedId ? await getPublicAudit(selectedId, { userId: user.id }) : null;

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Dashboard</h1>
          <p className="text-sm text-ink-soft">
            {profile?.email ?? user.email} · {profile?.plan ?? "free"} plan · {profile?.scans_used_this_month ?? 0} scans this month
          </p>
        </div>
        {profile?.is_admin && (
          <Link href="/admin/prompts" className="btn-ghost">⚙ Admin · Prompt manager</Link>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
        <aside className="space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wide text-ink-soft">Your scans</div>
          {!audits?.length && <p className="text-sm text-ink-soft">No scans yet — run your first one.</p>}
          {audits?.map((a) => (
            <Link
              key={a.id}
              href={`/dashboard?auditId=${a.id}`}
              className={`card block p-3 text-sm transition hover:border-brand ${a.id === selectedId ? "border-brand ring-2 ring-brand/15" : ""}`}
            >
              <div className="truncate font-semibold">{a.domain}</div>
              <div className="truncate text-xs text-ink-soft">vs {a.competitor_domain}</div>
              <div className="mt-1 text-xs">
                <b className="text-brand">{a.brand_score}</b> vs {a.competitor_score} ·{" "}
                {new Date(a.created_at).toLocaleDateString()}
              </div>
            </Link>
          ))}
        </aside>

        <section className="min-w-0 space-y-6">
          <details className="card p-4" open={!data}>
            <summary className="cursor-pointer text-sm font-semibold">＋ New scan</summary>
            <div className="mt-4">
              <Scanner signedIn />
            </div>
          </details>
          {data ? <AuditReport data={data} /> : null}
        </section>
      </div>
    </main>
  );
}
