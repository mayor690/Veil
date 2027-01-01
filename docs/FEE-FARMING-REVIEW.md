# Network-fee top-ups: farming review

Scope: `lib/server/sponsor.ts`, `app/api/sponsor/route.ts`, `lib/server/privy-auth.ts`, `lib/server/human.ts`, `lib/server/ip.ts`, and the Pro-payment top-up in `lib/server/plan.ts`.

## What is already strong

- Each top-up is sized to the calls it covers (no round numbers), so one top-up is worth very little.
- Three separate daily pools (setup, Pro payment, ongoing), so one cannot starve another.
- One top-up at a time per wallet, with the claim released if the send fails, and the pool counter rolled back.
- Setup is limited per signed-in account, not per wallet, and the Privy token is checked on the server against the app's keys, failing closed.
- The server only ever sends test BNB to the wallet. It cannot move funds or touch any policy. Only Veil's own contracts and functions are allowed, and no value is allowed in an intent.
- Everything degrades to "you pay the fee for this one", never to a broken flow.

## Gaps found

1. **Spoofable network address (fixed).** `clientIpOf` trusted `True-Client-IP` first. On Vercel that header is not set by the platform, so a visitor could send a new one on every request and look like a new network each time, walking around every per-network cap. It now uses only the headers the platform sets itself (`x-vercel-forwarded-for`, `x-real-ip`, `x-forwarded-for`).
2. **IPv6 looked like endless networks (fixed).** One connection usually owns a whole /64. Per-network limits now count the /64, not the full address.
3. **Ongoing top-ups had no guard beyond per wallet (fixed).** After the first setup, a wallet could get up to 12 top-ups a day, and a new wallet is free to make. The pool (0.5 test BNB a day) could be drained by a script, which would also lock out honest users. Ongoing top-ups now also use the quick check when it is switched on, and are capped at 40 a day per network.
4. **Ongoing top-up floor was 100 times the cost (fixed).** The minimum was 0.0005 test BNB. It is now 0.00005, so a top-up is worth almost nothing.

## Still open (recommended, not changed)

1. **Throwaway emails.** One setup top-up per account stops wallet farming, but email accounts are cheap to make. For a public launch set `SETUP_REQUIRE_SIGNIN=true` and turn on Turnstile (`TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`). For stronger protection, allow Google only, which needs a server call to Privy to see how the account signed in.
2. **Free test money makes Pro payments free.** On testnet anyone can mint test USDC, so a "verified payment" costs nothing. A farmer can pay, get Pro, and unlock the next Pro-payment top-up. It is capped by the 0.05 pool and 6 a day per network. Add a lifetime limit per wallet (for example 3) for the testnet rehearsal. On real USDC this stops being an issue.
3. **Use it or lose it.** Allow the next ongoing top-up only when the wallet's transaction count has gone up since the last one. With top-ups this small a farmer gains almost nothing either way, so this is optional.
4. **Setup floor.** `SETUP_MIN_TOPUP` is 0.0002. If the real cost of the setup calls is well under that at the current gas price, lower it toward the real cost.
5. **Status lookups.** `GET /api/sponsor?address=` tells anyone whether an address did its setup and how many top-ups it has used. Require the session token for that.
6. **Watch it.** Alert when a daily pool passes half, and when one network connection hits its cap more than a few days in a row. The owner panel's "sponsorship" switch is the emergency stop.

## Settings for a public launch

- `SETUP_REQUIRE_SIGNIN=true`
- Turnstile keys set
- Smaller pools: `SETUP_GAS_BUDGET=0.05`, `PLAN_GAS_BUDGET=0.02`, `SPONSORSHIP_DAILY_GAS_BUDGET=0.2`
- Keep the top-up wallet's balance small, and separate from the Auto Pay Agent key (it already is).
