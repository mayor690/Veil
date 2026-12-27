import { NextResponse } from "next/server";
import type { BreetStatus } from "@/lib/breet-shared";
import { flagOff } from "@/lib/server/admin";
import { breetEnabled, breetSandbox, cashOutAsset } from "@/lib/server/breet";
import { noStore } from "@/lib/server/handle-http";

export const runtime = "nodejs";

/** Is cash out to a bank switched on, and which asset would it use? No secrets, nothing about any person. */
export async function GET() {
  const sandbox = breetSandbox();
  const base: BreetStatus = { enabled: false, sandbox, offramp: { ready: false } };
  if (!breetEnabled() || (await flagOff("breet"))) return NextResponse.json(base, { headers: noStore });
  try {
    const { asset, testOnly } = await cashOutAsset();
    const status: BreetStatus = { enabled: true, sandbox, offramp: asset ? { ready: true, asset, testNetworkOnly: testOnly } : { ready: false, reason: "No USDC or USDT on BNB Smart Chain is enabled for cash out yet." } };
    return NextResponse.json(status, { headers: noStore });
  } catch {
    return NextResponse.json({ ...base, enabled: true, offramp: { ready: false, reason: "The cash out partner didn’t answer." } } satisfies BreetStatus, { headers: noStore });
  }
}
