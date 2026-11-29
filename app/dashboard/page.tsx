import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Scanner from "@/components/Scanner";

export const dynamic = "force-dynamic";

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ auditId?: string; welcome?: string }> }) {
  const { auditId, welcome } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  if (auditId) {
    const { data: audit } = await supabase.from("audits").select("site_id").eq("id", auditId).maybeSingle();
    if (audit?.site_id) redirect(`/dashboard/${audit.site_id}${welcome ? "?welcome=1" : ""}`);
  }
  const { data: sites } = await supabase.from("sites").select("id").order("last_scanned_at", { ascending: false, nullsFirst: false }).limit(1);
  if (sites?.[0]) redirect(`/dashboard/${sites[0].id}`);

  return (
    <main className="mx-auto max-w-3xl px-4 py-16 text-center">
      <h1 className="text-3xl font-extrabold">Let&apos;s scan your first store</h1>
      <p className="mt-2 text-ink-soft">We&apos;ll track it every week and build your AI visibility action plan.</p>
      <div className="mt-8">
        <Scanner signedIn />
      </div>
    </main>
  );
}
