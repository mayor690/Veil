import { NextResponse } from "next/server";
import { flagOff } from "@/lib/server/admin";
import { isAddress } from "viem";
import { checkIntents, fund, proOnlyGas, quota, readSponsorToken, setupDone, sponsorshipEnabled, DAILY_TX_LIMIT } from "@/lib/server/sponsor";
import { clientIp, fail, guard, noStore } from "@/lib/server/handle-http";
import { clientIpOf } from "@/lib/server/ip";
import { humanCheckOn, turnstileSiteKey, verifyHuman } from "@/lib/server/human";
import { verifyPrivyToken } from "@/lib/server/privy-auth";

export const runtime = "nodejs";
export const maxDuration = 45;

/** Is fee sponsorship on, and how much is left today for this wallet? No balances or other wallets are exposed. */
export async function GET(req: Request) {
  if (!sponsorshipEnabled() || (await flagOff("sponsorship"))) return NextResponse.json({ enabled: false }, { headers: noStore });
  const address = new URL(req.url).searchParams.get("address");
  let remaining: number | undefined;
  let done: boolean | undefined;
  if (address && isAddress(address)) { try { remaining = (await quota(address)).remaining; done = await setupDone(address); } catch { /* store down: treat as unknown */ } }
  return NextResponse.json({ enabled: true, limit: DAILY_TX_LIMIT, remaining, setupDone: done, proOnlyGas: proOnlyGas(), human: humanCheckOn() ? turnstileSiteKey() : undefined }, { headers: noStore });
}

/** Top a wallet up with just enough test BNB for the actions it is about to sign. Needs a signed-in session. */
export async function POST(req: Request) {
  if (!sponsorshipEnabled() || (await flagOff("sponsorship"))) return fail("Network fee sponsorship is off.", 503);
  const limited = await guard(req, "sponsor", 60);
  if (limited) return limited;
  const owner = readSponsorToken(req.headers.get("authorization"));
  if (!owner) return fail("Sign in again to cover network fees.", 401);
  const body = (await req.json().catch(() => null)) as { intents?: unknown; purpose?: unknown; human?: unknown; identity?: unknown } | null;
  const checked = checkIntents(body?.intents);
  if (!checked.ok) return fail(checked.error, 400);
  try {
    const ip = clientIpOf(req);
    // Asked only when a top-up would really be sent, so a wallet that already has enough never sees a check.
    const res = await fund(owner, checked, body?.purpose === "plan" ? "plan" : undefined, ip, humanCheckOn() ? () => verifyHuman(body?.human, ip) : undefined, body?.identity ? () => verifyPrivyToken(body.identity) : undefined);
    if (!res.ok) return NextResponse.json({ error: res.error, reason: res.reason }, { status: res.status, headers: noStore });
    return NextResponse.json({ covered: res.covered, funded: res.funded, hash: res.hash, amount: res.amount }, { headers: noStore });
  } catch {
    void clientIp;
    return fail("Couldn’t cover the network fee this time.", 502);
  }
}
