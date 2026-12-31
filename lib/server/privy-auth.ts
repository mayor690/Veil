/**
 * Checks a Privy sign-in token on the server without any extra package. A valid token proves the visitor is signed in to
 * your Privy app (Google or email) and gives their Privy user id. That id is how the free setup top-up is limited to one
 * per account instead of one per wallet, because making a new wallet is free but making a new Google account is not.
 *
 * Fails closed: with no app id, a bad signature, the wrong audience or an expired token it returns nothing.
 */
const appId = () => (process.env.NEXT_PUBLIC_PRIVY_APP_ID ?? process.env.PRIVY_APP_ID ?? "").trim();

const b64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
const json = <T,>(s: string): T => JSON.parse(new TextDecoder().decode(b64u(s))) as T;

type Jwk = JsonWebKey & { kid?: string };
let jwksCache: { at: number; id: string; keys: Jwk[] } | undefined;

async function keys(id: string, force = false): Promise<Jwk[]> {
  if (!force && jwksCache && jwksCache.id === id && Date.now() - jwksCache.at < 3_600_000) return jwksCache.keys;
  for (const url of [`https://auth.privy.io/api/v1/apps/${id}/jwks.json`, `https://api.privy.io/v1/apps/${id}/jwks.json`]) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(6_000), cache: "no-store" });
      if (!res.ok) continue;
      const list = ((await res.json()) as { keys?: Jwk[] }).keys;
      if (Array.isArray(list) && list.length) { jwksCache = { at: Date.now(), id, keys: list }; return list; }
    } catch { /* try the next address */ }
  }
  return jwksCache?.id === id ? jwksCache.keys : [];
}

/** The Privy user id (`did:privy:…`) for a valid access token, or undefined. */
export async function verifyPrivyToken(token: unknown): Promise<string | undefined> {
  const id = appId();
  if (!id || typeof token !== "string" || token.length < 40 || token.length > 8_192) return undefined;
  try {
    const [h, p, sig] = token.split(".");
    if (!h || !p || !sig) return undefined;
    const header = json<{ alg?: string; kid?: string }>(h);
    if (header.alg !== "ES256") return undefined;
    const claims = json<{ iss?: string; aud?: string | string[]; sub?: string; exp?: number }>(p);
    if (claims.iss !== "privy.io") return undefined;
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!aud.includes(id)) return undefined;
    if (typeof claims.exp !== "number" || claims.exp * 1000 < Date.now() - 30_000) return undefined;
    if (typeof claims.sub !== "string" || !claims.sub.startsWith("did:privy:") || claims.sub.length > 200) return undefined;

    const verify = async (list: Jwk[]) => {
      const candidates = header.kid ? list.filter((k) => k.kid === header.kid) : list;
      for (const jwk of candidates) {
        const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
        if (await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, b64u(sig), new TextEncoder().encode(`${h}.${p}`))) return true;
      }
      return false;
    };
    if (await verify(await keys(id))) return claims.sub;
    // A key rotated since we cached the list: look once more.
    if (await verify(await keys(id, true))) return claims.sub;
    return undefined;
  } catch { return undefined; }
}
