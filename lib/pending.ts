export const PENDING_COOKIE = "geo_pending_audit";

export function encodePending(id: string, token: string) {
  return `${id}.${token}`;
}

export function decodePending(value: string | undefined | null): { id: string; token: string } | null {
  if (!value) return null;
  const i = value.indexOf(".");
  if (i === -1) return null;
  const id = value.slice(0, i);
  const token = value.slice(i + 1);
  if (!/^[0-9a-f-]{36}$/i.test(id) || !token) return null;
  return { id, token };
}
