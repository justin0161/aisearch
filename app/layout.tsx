import type { Metadata } from "next";
import Link from "next/link";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import { APP_NAME, appUrl } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  metadataBase: new URL(appUrl()),
  title: `${APP_NAME} — AI Search Visibility for E-commerce Stores`,
  description:
    "See where your store stands on ChatGPT, Perplexity, Gemini and Claude, who AI recommends instead of you, and exactly what to fix. Free instant scan.",
  openGraph: { title: `${APP_NAME} — Is your store the answer when shoppers ask AI?`, images: ["/api/og"] },
  twitter: { card: "summary_large_image" },
};

async function currentUser() {
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    return data.user;
  } catch {
    return null;
  }
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="min-h-screen">
        <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#05060c]/70 backdrop-blur-xl">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
            <Link href="/" className="flex items-center gap-2 font-bold tracking-tight">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br from-violet-500 to-sky-400 text-sm text-white shadow-[0_0_20px_rgba(139,92,246,0.5)]">◎</span>
              {APP_NAME}
              <span className="pill hidden border border-white/10 text-ink-soft sm:inline-flex">for e-commerce</span>
            </Link>
            <nav className="flex items-center gap-2 text-sm">
              {user ? (
                <>
                  <Link href="/dashboard" className="btn-ghost py-1.5">Dashboard</Link>
                  <form action="/auth/signout" method="post">
                    <button className="btn py-1.5 text-ink-soft hover:text-ink">Sign out</button>
                  </form>
                </>
              ) : (
                <Link href="/login" className="btn-primary py-1.5">Sign in</Link>
              )}
            </nav>
          </div>
        </header>
        {children}
        <footer className="mx-auto max-w-6xl border-t border-white/[0.06] px-4 py-10 text-center text-xs text-ink-soft">
          © {new Date().getFullYear()} {APP_NAME} · AI search visibility for e-commerce stores
        </footer>
      </body>
    </html>
  );
}
