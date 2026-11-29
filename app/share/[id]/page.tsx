import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { APP_NAME } from "@/lib/env";

export const dynamic = "force-dynamic";

async function loadScore(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  let db;
  try {
    db = createAdminClient();
  } catch {
    return null;
  }
  const { data } = await db
    .from("audits")
    .select("id, domain, competitor_domain, brand_score, competitor_score, inferred_category, technical_checks, created_at")
    .eq("id", id)
    .eq("status", "complete")
    .maybeSingle();
  return data;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const a = await loadScore(id);
  if (!a) return { title: APP_NAME };
  const title = `${a.domain} scores ${a.brand_score}/100 for AI search visibility`;
  return {
    title,
    description: `${a.domain} vs ${a.competitor_domain}: ${a.brand_score} vs ${a.competitor_score} on the ${APP_NAME} AI Visibility Score.`,
    openGraph: { title, images: [`/api/og?id=${a.id}`] },
    twitter: { card: "summary_large_image", title, images: [`/api/og?id=${a.id}`] },
  };
}

export default async function SharePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = await loadScore(id);
  if (!a) notFound();
  const tc = (a.technical_checks ?? {}) as { brandName?: string; competitorName?: string; score?: number };
  const win = a.brand_score >= a.competitor_score;
  return (
    <main className="mx-auto max-w-3xl px-4 py-16">
      <div className="card overflow-hidden">
        <div className="bg-gradient-to-br from-brand to-indigo-400 p-8 text-white">
          <div className="text-sm font-semibold opacity-80">{APP_NAME} · AI Visibility Score</div>
          <h1 className="mt-2 text-3xl font-extrabold">{tc.brandName ?? a.domain}</h1>
          <p className="opacity-90">{a.inferred_category}</p>
        </div>
        <div className="grid grid-cols-2 divide-x divide-line">
          <div className="p-8 text-center">
            <div className="text-6xl font-extrabold text-brand">{a.brand_score}</div>
            <div className="mt-1 font-semibold">{a.domain}</div>
          </div>
          <div className="p-8 text-center">
            <div className="text-6xl font-extrabold text-slate-400">{a.competitor_score}</div>
            <div className="mt-1 font-semibold">{a.competitor_domain}</div>
          </div>
        </div>
        <div className="border-t border-line p-6 text-center">
          <p className="text-ink-soft">
            {win ? "AI engines recommend this brand as often as its competitor. 🏆" : "AI engines recommend the competitor more often — there's room to grow."}
          </p>
          <Link href="/" className="btn-primary mt-5">Check your own AI visibility — free →</Link>
        </div>
      </div>
    </main>
  );
}
