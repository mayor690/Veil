import { createPublicClient, http, parseAbi } from "viem";
import { mainnet } from "viem/chains";
import { CURRENCIES, type RateMap, type RatesPayload } from "@/lib/currency";

export const runtime = "nodejs";
export const revalidate = 600;

const CODES = CURRENCIES.map((c) => c.code).filter((c) => c !== "USD");

/** Chainlink FX price feeds on Ethereum mainnet, from Chainlink's public feed directory. Each is checked onchain before use. */
const CHAINLINK_FEEDS: Record<string, `0x${string}`> = {
  EUR: "0xb49f677943BC038e9857d61E7d053CaA2C1734C1",
  GBP: "0x5c0Ab2d9b5a7ed9f470386e82BB36A3613cDd4b5",
  JPY: "0xBcE206caE7f0ec07b545EddE332A47C2F75bbeb3",
  CNY: "0xeF8A4aF35cd47424672E3C590aBD37FBB7A7759a",
  BRL: "0x3126E7F38D5f60f4E2B6ec3511C7bdbD79317Df1",
  MXN: "0xdb4881Ab0ad6b8423f76dd8C9d65542749a1dB77",
  ARS: "0xD467dc4668DD8FdD762c7D18A198E85f380D0ED7",
  KRW: "0x01435677FB11763550905594A16B645847C1d0F3",
  AUD: "0x77F9710E7d0A19669A13c055F62cd80d313dF022",
  CHF: "0x449d117117838fFA61263B61dA6301AA2a88B13A",
  PHP: "0x3C7dB4D25deAb7c89660512C5494Dc9A3FC40f78",
  TRY: "0xB09fC5fD3f11Cf9eb5E1C5Dba43114e3C9f477b5",
  IDR: "0x91b99C9b75aF469a71eE1AB528e8da994A5D7030",
  CAD: "0xa34317DB73e77d453b1B8d04550c44D10e981C8e",
  NZD: "0x3977CFc9e4f29C184D4675f4EB8e0013236e5f3e",
  SGD: "0xe25277fF4bbF9081C75Ab0EB13B4A13a721f3E13",
};
const feedAbi = parseAbi([
  "function description() view returns (string)",
  "function decimals() view returns (uint8)",
  "function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
]);
/** FX feeds pause over the weekend, so a few days old is still fine. */
const MAX_AGE_S = 4 * 24 * 3600;

async function chainlink(): Promise<Record<string, number>> {
  const client = createPublicClient({ chain: mainnet, transport: http(undefined, { timeout: 8_000 }) });
  const entries = Object.entries(CHAINLINK_FEEDS);
  const calls = entries.flatMap(([, address]) => [
    { address, abi: feedAbi, functionName: "description" as const },
    { address, abi: feedAbi, functionName: "decimals" as const },
    { address, abi: feedAbi, functionName: "latestRoundData" as const },
  ]);
  const res = await client.multicall({ contracts: calls, allowFailure: true });
  const now = Math.floor(Date.now() / 1000);
  const out: Record<string, number> = {};
  entries.forEach(([code], i) => {
    const [d, dec, round] = [res[i * 3], res[i * 3 + 1], res[i * 3 + 2]];
    if (d.status !== "success" || dec.status !== "success" || round.status !== "success") return;
    if (String(d.result).replace(/\s/g, "") !== `${code}/USD`) return; // only a feed that really is CODE / USD
    const [, answer, , updatedAt] = round.result as readonly [bigint, bigint, bigint, bigint, bigint];
    if (answer <= 0n || now - Number(updatedAt) > MAX_AGE_S) return;
    const usdPerUnit = Number(answer) / 10 ** Number(dec.result);
    if (usdPerUnit > 0) out[code] = 1 / usdPerUnit; // units of CODE per 1 USD
  });
  return out;
}

async function frankfurter(): Promise<Record<string, number>> {
  const r = await fetch("https://api.frankfurter.dev/v1/latest?base=USD", { next: { revalidate: 600 }, signal: AbortSignal.timeout(8_000) });
  if (!r.ok) throw new Error(`Frankfurter ${r.status}`);
  const j = (await r.json()) as { rates?: Record<string, number> };
  return j.rates ?? {};
}

async function coingecko(): Promise<Record<string, number>> {
  const vs = CODES.map((c) => c.toLowerCase()).join(",");
  const r = await fetch(`https://api.coingecko.com/api/v3/simple/price?ids=usd-coin&vs_currencies=${vs}`, { next: { revalidate: 600 }, signal: AbortSignal.timeout(8_000) });
  if (!r.ok) throw new Error(`CoinGecko ${r.status}`);
  const j = (await r.json()) as { "usd-coin"?: Record<string, number> };
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(j["usd-coin"] ?? {})) if (typeof v === "number" && v > 0) out[k.toUpperCase()] = v;
  return out;
}

/**
 * Display rates for 1 USDC (about 1 USD). Chainlink on-chain FX feeds first, then the ECB reference rates
 * from Frankfurter, then CoinGecko for the currencies the first two do not cover. Each source can fail on its own.
 */
export async function GET() {
  const [cl, fr, cg] = await Promise.allSettled([chainlink(), frankfurter(), coingecko()]);
  const rates: RateMap = { USD: { rate: 1, source: "ECB" } };
  for (const code of CODES) {
    const c = cl.status === "fulfilled" ? cl.value[code] : undefined;
    const f = fr.status === "fulfilled" ? fr.value[code] : undefined;
    const g = cg.status === "fulfilled" ? cg.value[code] : undefined;
    if (c) rates[code] = { rate: c, source: "Chainlink" };
    else if (f) rates[code] = { rate: f, source: "ECB" };
    else if (g) rates[code] = { rate: g, source: "CoinGecko" };
  }
  const body: RatesPayload = { base: "USD", updatedAt: Date.now(), rates };
  return Response.json(body, { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=3600" } });
}
