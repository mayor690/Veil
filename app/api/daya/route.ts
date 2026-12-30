import { NextResponse } from "next/server";
import { OFF_DAYA, type DayaStatus } from "@/lib/daya-shared";
import { flagOff } from "@/lib/server/admin";
import { dayaEnabled, dayaSandbox, usdcSupport } from "@/lib/server/daya";
import { dayaFee } from "@/lib/server/platform-fee";
import { noStore } from "@/lib/server/handle-http";

export const runtime = "nodejs";

/** Is cash out or a naira top-up available, and on which network? No secrets, nothing about any person. */
export async function GET() {
  const sandbox = dayaSandbox();
  if (!dayaEnabled() || (await flagOff("daya"))) return NextResponse.json({ ...OFF_DAYA, sandbox }, { headers: noStore });
  try {
    const [off, on] = await Promise.all([usdcSupport("deposit"), usdcSupport("withdraw")]);
    const status: DayaStatus = {
      enabled: true, sandbox, feePercent: dayaFee().percent,
      offramp: off.asset ? { ready: true, asset: off.asset } : { ready: false, reason: off.reason },
      onramp: on.asset ? { ready: true, asset: on.asset } : { ready: false, reason: on.reason },
    };
    return NextResponse.json(status, { headers: noStore });
  } catch {
    const down = { ready: false, reason: "The bank transfer partner didn’t answer." };
    return NextResponse.json({ enabled: true, sandbox, offramp: down, onramp: down } satisfies DayaStatus, { headers: noStore });
  }
}
