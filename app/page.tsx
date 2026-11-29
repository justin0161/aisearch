import Scanner from "@/components/Scanner";
import { createClient } from "@/lib/supabase/server";

const FEATURES = [
  { icon: "📊", title: "AI Visibility Score", body: "A 0–100 score for you and your competitor across ChatGPT, Perplexity and Gemini." },
  { icon: "🧭", title: "Prompt Matrix", body: "10 high-intent buyer prompts with full transcripts, rankings, sentiment and sources." },
  { icon: "🔗", title: "Citation Gap Finder", body: "The exact review sites and articles AI cites for your competitor — but not for you." },
  { icon: "🤖", title: "Technical GEO + llms.txt", body: "Check AI crawler access and generate a ready-to-ship llms.txt in one click." },
];

export default async function Home() {
  let signedIn = false;
  try {
    const supabase = await createClient();
    signedIn = Boolean((await supabase.auth.getUser()).data.user);
  } catch {
    /* env not configured */
  }

  return (
    <main>
      <section className="relative overflow-hidden px-4 pb-16 pt-16 text-center sm:pt-24">
        <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(60%_60%_at_50%_0%,#e0e7ff_0%,transparent_70%)]" />
        <span className="pill mb-5 border border-brand/20 bg-white text-brand">✦ The Moz for AI Search · 100% free</span>
        <h1 className="mx-auto max-w-3xl text-4xl font-extrabold tracking-tight sm:text-6xl">
          Does ChatGPT recommend <span className="text-brand">you</span> — or your competitor?
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-lg text-ink-soft">
          Run an instant AI Search Visibility (GEO) audit. See where you rank in AI answers, which sources AI cites instead of you, and fix it.
        </p>
        <div className="mt-10">
          <Scanner signedIn={signedIn} />
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-4 px-4 pb-16 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map((f) => (
          <div key={f.title} className="card p-5">
            <div className="text-2xl">{f.icon}</div>
            <h3 className="mt-3 font-bold">{f.title}</h3>
            <p className="mt-1 text-sm text-ink-soft">{f.body}</p>
          </div>
        ))}
      </section>

      <section className="mx-auto max-w-3xl px-4 pb-10 text-center">
        <h2 className="text-2xl font-bold">How it works</h2>
        <ol className="mt-6 grid gap-4 text-left sm:grid-cols-3">
          {[
            ["1", "Enter two domains", "Your site and the competitor you lose deals to."],
            ["2", "We ask the AI engines", "Real buyer questions, run in parallel across engines."],
            ["3", "Get your fix list", "Citation gaps, crawler fixes and an llms.txt to ship."],
          ].map(([n, t, b]) => (
            <li key={n} className="card p-5">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-brand text-sm font-bold text-white">{n}</span>
              <div className="mt-3 font-semibold">{t}</div>
              <div className="text-sm text-ink-soft">{b}</div>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
