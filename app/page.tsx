import Scanner from "@/components/Scanner";
import HeroDemo from "@/components/HeroDemo";
import { createClient } from "@/lib/supabase/server";
import { PlatformBadge } from "@/components/ui";

const STEPS = [
  { icon: "🔍", title: "Enter your store", body: "Just your web address. No signup, no setup." },
  { icon: "🤖", title: "We ask the AIs", body: "Real shopping questions on ChatGPT, Perplexity, Gemini & Claude." },
  { icon: "📈", title: "Get your game plan", body: "Your grade, who's beating you, and simple fixes ranked by impact." },
];

const FAQ = [
  ["What is AI search visibility?", "More and more shoppers ask AI assistants like ChatGPT “where should I buy…?” instead of searching Google. Your AI visibility is how often those assistants recommend your store."],
  ["Is it really free?", "Yes. The scan is free with no signup. Create a free account to unlock your full fix list and weekly tracking."],
  ["Which stores does it work with?", "Any online store — Shopify, WooCommerce, BigCommerce, Wix, Squarespace, Magento or custom-built."],
  ["Do I need to be technical?", "No. Every fix comes with plain-English, step-by-step instructions. Many take under 10 minutes."],
  ["How do I know it's working?", "We re-scan your store every week and show your score over time, so you can see exactly which fixes moved the needle."],
];

function MiniMock() {
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <div className="card-lg p-5">
        <div className="text-xs font-semibold uppercase tracking-wider text-ink-soft">Your grade</div>
        <div className="mt-3 flex items-center gap-4">
          <div className="grid h-20 w-20 place-items-center rounded-2xl bg-amber-500/10 text-5xl font-black text-amber-300">C</div>
          <div>
            <div className="text-3xl font-extrabold">54<span className="text-base text-ink-soft">/100</span></div>
            <div className="text-sm font-semibold text-emerald-300">▲ +12 this month</div>
          </div>
        </div>
        <p className="mt-4 text-sm text-ink-soft">One simple score for how often AI recommends you — tracked every week.</p>
      </div>
      <div className="card-lg p-5">
        <div className="text-xs font-semibold uppercase tracking-wider text-ink-soft">Who AI recommends</div>
        <div className="mt-3 space-y-2.5">
          {[["Northbeam", 78, "rgba(255,255,255,0.16)"], ["You", 54, "linear-gradient(90deg,#8b5cf6,#38bdf8)"], ["Lumora", 41, "rgba(255,255,255,0.16)"]].map(([n, v, c]) => (
            <div key={n as string}>
              <div className="flex justify-between text-sm"><span className={n === "You" ? "font-bold text-brand" : "font-medium"}>{n}</span><span className="font-bold">{v}%</span></div>
              <div className="mt-1 h-2.5 rounded-full bg-mist"><div className="h-full rounded-full" style={{ width: `${v}%`, background: c as string }} /></div>
            </div>
          ))}
        </div>
        <p className="mt-4 text-sm text-ink-soft">See exactly which stores AI picks over you — and by how much.</p>
      </div>
      <div className="card-lg p-5">
        <div className="text-xs font-semibold uppercase tracking-wider text-ink-soft">Your next moves</div>
        <div className="mt-3 space-y-2">
          {[["⭐", "Get on the review sites AI trusts", 12], ["🏷️", "Make products readable by AI", 10], ["🤖", "Let ChatGPT visit your store", 15]].map(([i, t, p]) => (
            <div key={t as string} className="flex items-center gap-2 rounded-xl bg-mist px-3 py-2 text-sm">
              <span>{i}</span><span className="flex-1 font-medium">{t}</span><span className="font-bold text-emerald-300">+{p}</span>
            </div>
          ))}
        </div>
        <p className="mt-4 text-sm text-ink-soft">Simple fixes, ranked by impact. Tick them off and watch your grade climb.</p>
      </div>
    </div>
  );
}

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
      {/* Hero */}
      <section id="top" className="hero-dark relative overflow-hidden px-4 pb-20 pt-14 text-white sm:pt-20">
        <div className="grid-bg pointer-events-none absolute inset-0" aria-hidden />
        <div className="relative mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-[1.15fr_1fr]">
          <div className="text-center lg:text-left">
            <span className="fade-up inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-white/80">
              <span className="relative flex h-2 w-2"><span className="pulse-ring absolute inline-flex h-full w-full rounded-full bg-emerald-400" /><span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" /></span>
              The AI visibility tracker for online stores
            </span>
            <h1 className="fade-up delay-1 mt-5 text-4xl font-extrabold leading-[1.05] sm:text-6xl">
              Shoppers ask AI what to buy.
              <br />
              <span className="text-gradient">Is your store the answer?</span>
            </h1>
            <p className="fade-up delay-2 mx-auto mt-5 max-w-xl text-lg text-white/70 lg:mx-0">
              Find out in 30 seconds how often ChatGPT, Perplexity, Gemini and Claude recommend your store — and get a simple plan to show up more.
            </p>
            <div className="fade-up delay-3 mt-8 lg:max-w-xl">
              <Scanner signedIn={signedIn} onDark />
            </div>
            <div className="fade-up delay-4 mt-6 flex flex-wrap items-center justify-center gap-2 text-xs text-white/60 lg:justify-start">
              <span>Checks</span>
              {[["openai", "ChatGPT"], ["perplexity", "Perplexity"], ["gemini", "Gemini"], ["claude", "Claude"]].map(([id, l]) => (
                <span key={id} className="flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-white/90">
                  <PlatformBadge id={id} size={16} /> {l}
                </span>
              ))}
            </div>
          </div>
          <div className="fade-up delay-3 hidden lg:block">
            <HeroDemo />
          </div>
        </div>
      </section>

      {/* Scan results render here (portal from Scanner) */}
      <div id="scan-results" className="px-4" />

      {/* How it works */}
      <section className="mx-auto max-w-6xl px-4 py-20">
        <div className="text-center">
          <div className="text-sm font-semibold uppercase tracking-wider text-brand">How it works</div>
          <h2 className="mt-2 text-3xl font-extrabold sm:text-4xl">From invisible to recommended</h2>
        </div>
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <div key={s.title} className="card-lg relative p-6">
              <span className="absolute right-5 top-5 text-5xl font-black text-mist">{i + 1}</span>
              <div className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-brand to-violet-500 text-2xl shadow-lg shadow-brand/30">{s.icon}</div>
              <h3 className="mt-5 text-lg font-bold">{s.title}</h3>
              <p className="mt-1 text-ink-soft">{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* What you get */}
      <section className="border-y border-white/[0.06] bg-white/[0.015] py-20">
        <div className="mx-auto max-w-6xl px-4">
          <div className="text-center">
            <div className="text-sm font-semibold uppercase tracking-wider text-brand">What you get</div>
            <h2 className="mt-2 text-3xl font-extrabold sm:text-4xl">Everything you need. Nothing you don&apos;t.</h2>
            <p className="mx-auto mt-3 max-w-2xl text-ink-soft">No jargon, no spreadsheets. A clear grade, the competition, and the exact next steps — updated every week.</p>
          </div>
          <div className="mt-10"><MiniMock /></div>
          <p className="mt-4 text-center text-xs text-ink-soft">Example report for illustration.</p>
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-3xl px-4 py-20">
        <h2 className="text-center text-3xl font-extrabold">Questions</h2>
        <div className="mt-8 space-y-3">
          {FAQ.map(([q, a]) => (
            <details key={q} className="card-lg group p-5">
              <summary className="flex cursor-pointer list-none items-center justify-between font-semibold">
                {q}
                <span className="text-brand transition group-open:rotate-45">＋</span>
              </summary>
              <p className="mt-3 text-ink-soft">{a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* Final CTA */}
      <section className="px-4 pb-20">
        <div className="hero-dark glow-border relative mx-auto max-w-5xl overflow-hidden rounded-[2rem] border border-white/10 bg-white/[0.02] px-6 py-14 text-center text-white">
          <div className="grid-bg pointer-events-none absolute inset-0" aria-hidden />
          <h2 className="relative text-3xl font-extrabold sm:text-4xl">Be the store AI recommends.</h2>
          <p className="relative mx-auto mt-3 max-w-xl text-white/70">Free scan. Clear grade. A plan you can act on today.</p>
          <a href="#top" className="relative mt-7 inline-flex rounded-2xl bg-white px-7 py-4 font-bold text-black shadow-[0_8px_40px_-8px_rgba(255,255,255,0.5)] transition hover:scale-[1.02]">Scan my store free →</a>
        </div>
      </section>
    </main>
  );
}
