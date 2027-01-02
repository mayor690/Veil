import { NextResponse } from "next/server";
import { readSite } from "@/lib/server/site";

export const runtime = "nodejs";

/** The footer's contact and social links. They are public by nature. */
export async function GET() {
  return NextResponse.json(await readSite(), { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } });
}
