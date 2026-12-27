import { NextResponse } from "next/server";
import { flagOff } from "@/lib/server/admin";
import { banks, breetEnabled, BreetError } from "@/lib/server/breet";
import { fail, guard, noStore } from "@/lib/server/handle-http";

export const runtime = "nodejs";

/** Nigerian banks, for the picker. The list is the same for everyone and is cached. */
export async function GET(req: Request) {
  if (!breetEnabled() || (await flagOff("breet"))) return fail("Cash out isn’t switched on.", 503);
  const limited = await guard(req, "breet-banks", 30);
  if (limited) return limited;
  try { return NextResponse.json({ banks: await banks() }, { headers: noStore }); }
  catch (e) { return fail(e instanceof BreetError ? e.message : "Couldn’t load the banks.", 502); }
}
