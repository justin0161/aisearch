import Scanner from "@/components/Scanner";
import { createClient } from "@/lib/supabase/server";
import { PlatformBadge } from "@/components/ui";

const FEATURES = [
  { icon: "📈", title: "AI Visibility Score", body: "One number for how often ChatGPT, Perplexity, Gemini and Claude recommend your store — tracked every week." },
  { icon: "🥊", title: "Competitor share of voice", body: "See exactly which stores AI recommends instead of you, and where you rank against them." },
  { icon: "✅", title: "Action plan that updates itself", body: "Prioritised fixes with step-by-step guides. Fix something and we detect it on your next scan." },
  { icon: "🔗", title: "Citation gap finder", body: "The review sites, Reddit threads and articles AI trusts — and how to get your store featured." },
  { icon: "🧩", title: "Product data & AI readiness", body: "Product schema, reviews, policies, crawler access and a ready-made llms.txt for your store." },
  { icon: "🔔", title: "Weekly rescans & tips", body: "Your store is re-scanned automatically, with fresh AI search tips as the platforms change." },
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
      <section className="relative overflow-hidden px-4 pb-16 pt-14 text-center sm:pt-20">
        <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[560px] bg-[radial-gradient(55%_60%_at_50%_0%,#e0e7ff_0%,#f5f3ff_45%,transparent_75%)]" />
        <span className="pill mb-5 border border-brand/20 bg-white px-3 py-1 text-brand">✦ AI search visibility for e-commerce stores</span>
        <h1 className="mx-auto max-w-4xl text-4xl font-extrabold tracking-tight sm:text-6xl">
          Shoppers ask AI what to buy.
          <br /> <span className="bg-gradient-to-r from-brand to-violet-500 bg-clip-text text-transparent">Is your store the answer?</span>
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-lg text-ink-soft">
          Enter your store&apos;s web address. In about 30 seconds see where you stand on every major AI platform, who AI recommends instead of you, and exactly what to fix.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3 text-sm text-ink-soft">
          {[["openai", "ChatGPT"], ["perplexity", "Perplexity"], ["gemini", "Gemini"], ["claude", "Claude"]].map(([id, l]) => (
            <span key={id} className="flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5">
              <PlatformBadge id={id} size={18} /> {l}
            </span>
          ))}
        </div>
        <div className="mt-8">
          <Scanner signedIn={signedIn} />
        </div>
        <p className="mt-4 text-xs text-ink-soft">Works with Shopify, WooCommerce, BigCommerce, Magento, Wix, Squarespace and custom stores.</p>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-16">
        <h2 className="text-center text-2xl font-bold sm:text-3xl">The Moz for AI shopping search</h2>
        <p className="mx-auto mt-2 max-w-2xl text-center text-ink-soft">
          Shoppers increasingly ask AI &ldquo;where should I buy…?&rdquo; instead of Googling. We show you how to become the store it recommends — and keep you there.
        </p>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="card p-5">
              <div className="text-2xl">{f.icon}</div>
              <h3 className="mt-3 font-bold">{f.title}</h3>
              <p className="mt-1 text-sm text-ink-soft">{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-4 pb-12">
        <div className="card grid gap-6 p-8 sm:grid-cols-3">
          {[
            ["1", "Scan", "Type your store address. No signup needed."],
            ["2", "See the gap", "Your score on each AI platform, competitors and missed citations."],
            ["3", "Climb", "Work through your action plan. We rescan weekly and track your progress."],
          ].map(([n, t, b]) => (
            <div key={n}>
              <span className="grid h-8 w-8 place-items-center rounded-full bg-brand text-sm font-bold text-white">{n}</span>
              <div className="mt-3 font-semibold">{t}</div>
              <div className="text-sm text-ink-soft">{b}</div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
