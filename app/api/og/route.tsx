import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { APP_NAME } from "@/lib/env";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");
  let audit: { domain: string; competitor_domain: string; brand_score: number; competitor_score: number } | null = null;
  if (id && /^[0-9a-f-]{36}$/i.test(id)) {
    try {
      const { data } = await createAdminClient()
        .from("audits")
        .select("domain, competitor_domain, brand_score, competitor_score")
        .eq("id", id)
        .maybeSingle();
      audit = data;
    } catch {
      audit = null;
    }
  }

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 64,
          background: "linear-gradient(135deg, #4f46e5 0%, #818cf8 100%)",
          color: "white",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", fontSize: 32, fontWeight: 700, opacity: 0.9 }}>◎ {APP_NAME} · AI Visibility Score</div>
        {audit ? (
          <div style={{ display: "flex", alignItems: "flex-end", gap: 64 }}>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ fontSize: 180, fontWeight: 800, lineHeight: 1 }}>{audit.brand_score}</div>
              <div style={{ fontSize: 40, fontWeight: 700 }}>{audit.domain}</div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", opacity: 0.7 }}>
              <div style={{ fontSize: 110, fontWeight: 800, lineHeight: 1 }}>{audit.competitor_score}</div>
              <div style={{ fontSize: 32 }}>{audit.competitor_domain ? `vs ${audit.competitor_domain}` : "top competitor"}</div>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.05 }}>Is your store the answer AI gives?</div>
            <div style={{ fontSize: 36, marginTop: 16, opacity: 0.9 }}>Free AI search scan for e-commerce: ChatGPT, Perplexity, Gemini & Claude</div>
          </div>
        )}
        <div style={{ display: "flex", fontSize: 28, opacity: 0.85 }}>The Moz for AI shopping search — scan your store free</div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
}
