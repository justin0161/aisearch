import type { Metadata } from "next";
import Link from "next/link";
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
    <html lang="en">
      <body className="min-h-screen">
        <header className="sticky top-0 z-30 border-b border-line/70 bg-white/80 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
            <Link href="/" className="flex items-center gap-2 font-bold tracking-tight">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-brand text-white text-sm">◎</span>
              {APP_NAME}
              <span className="pill hidden bg-brand-soft text-brand sm:inline-flex">for e-commerce</span>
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
                <Link href="/login" className="btn-ghost py-1.5">Sign in</Link>
              )}
            </nav>
          </div>
        </header>
        {children}
        <footer className="mx-auto max-w-6xl px-4 py-10 text-center text-xs text-ink-soft">
          © {new Date().getFullYear()} {APP_NAME} · AI search visibility for e-commerce stores
        </footer>
      </body>
    </html>
  );
}
