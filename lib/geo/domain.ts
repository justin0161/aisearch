/** Normalise user input like "https://www.Acme.com/pricing" → "acme.com". */
export function normalizeDomain(input: string): string | null {
  let s = input.trim().toLowerCase();
  if (!s) return null;
  s = s.replace(/^[a-z]+:\/\//, "").replace(/^www\./, "");
  s = s.split(/[/?#]/)[0].split(":")[0];
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s)) return null;
  if (s.length > 253) return null;
  // Block obvious internal targets (SSRF guard).
  if (/^(localhost|.*\.local|.*\.internal)$/.test(s)) return null;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(s)) return null;
  return s;
}

/** "acme-labs.co.uk" → "Acme Labs" */
export function brandFromDomain(domain: string): string {
  const parts = domain.split(".");
  const secondLevel = new Set(["co", "com", "org", "net", "ac", "gov"]);
  let root = parts[0];
  if (parts.length >= 3 && secondLevel.has(parts[parts.length - 2])) root = parts[parts.length - 3];
  else if (parts.length >= 2) root = parts[parts.length - 2];
  return root
    .split("-")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

/** True if `host` is `domain` or a subdomain of it. */
export function sameSite(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}
