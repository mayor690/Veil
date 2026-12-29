import { NextResponse } from "next/server";
import { banks } from "@/lib/server/daya";
import { dayaFail, gate, isResponse } from "@/lib/server/daya-http";
import { noStore } from "@/lib/server/handle-http";

export const runtime = "nodejs";

/** Nigerian banks, for the picker. The list is the same for everyone and is cached. */
export async function GET(req: Request) {
  const g = await gate(req, "daya-banks", 30, { session: false });
  if (isResponse(g)) return g;
  try { return NextResponse.json({ banks: await banks() }, { headers: noStore }); }
  catch (e) { return dayaFail(e, "Couldn’t load the banks."); }
}
