"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function AuthGate({
  title = "Unlock your full AI visibility report",
  subtitle = "Free forever plan · no credit card · takes 10 seconds",
  claim,
  compact = false,
}: {
  title?: string;
  subtitle?: string;
  /** "<auditId>.<sessionToken>" — carried through the magic link so the scan unlocks on any device. */
  claim?: string | null;
  compact?: boolean;
}) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  const redirectTo = () => {
    const url = new URL("/auth/callback", window.location.origin);
    if (claim) url.searchParams.set("claim", claim);
    return url.toString();
  };

  async function google() {
    setError(null);
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: redirectTo() },
    });
    if (error) {
      setError(error.message.includes("not enabled") ? "Google sign-in isn't enabled yet — use email below." : error.message);
    }
  }

  async function magicLink(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    setError(null);
    const { error } = await createClient().auth.signInWithOtp({
      email,
      options: { emailRedirectTo: redirectTo() },
    });
    if (error) {
      setState("error");
      setError(error.message);
    } else setState("sent");
  }

  return (
    <div className={compact ? "" : "card mx-auto max-w-md p-6 text-center shadow-xl shadow-brand/10"}>
      {!compact && (
        <>
          <div className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-full bg-brand-soft text-xl text-brand">🔓</div>
          <h3 className="text-lg font-bold">{title}</h3>
          <p className="mt-1 text-sm text-ink-soft">{subtitle}</p>
        </>
      )}
      <div className="mt-5 space-y-3">
        <button onClick={google} className="btn-ghost w-full" type="button">
          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
            <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
            <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
            <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
            <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
          </svg>
          Continue with Google
        </button>
        <div className="flex items-center gap-3 text-xs text-ink-soft">
          <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
        </div>
        {state === "sent" ? (
          <p className="rounded-xl bg-green-50 p-3 text-sm text-good">
            Check <b>{email}</b> for your sign-in link. It unlocks this exact scan.
          </p>
        ) : (
          <form onSubmit={magicLink} className="flex gap-2">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              className="input"
              aria-label="Email address"
            />
            <button className="btn-primary shrink-0" disabled={state === "sending"}>
              {state === "sending" ? "Sending…" : "Email link"}
            </button>
          </form>
        )}
        {error && <p className="text-sm text-bad">{error}</p>}
      </div>
    </div>
  );
}
