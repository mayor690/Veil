# Veil packages: plan

Status: first testnet release built. Decisions made:

- **Treasury:** set in the owner panel (Veil plans), not hardcoded. Plans stay off, and everything stays free, until a treasury is saved. It can be rotated any time. It must be a wallet you control, not the shared deployer. The panel refuses the zero address and Veil's own contract addresses.
- **Prices:** Pro is $5 a month or $56 a year, editable in the owner panel with no deploy. Note that $56 a year is about 7% off twelve months ($60), not 20%. $48 would be 20%.
- **Rehearsal:** the first release runs on BNB Testnet with free test USDC, so no real charge.
- **What Pro adds** (all new in this release, so nothing that was free is taken away): unlimited goals (Free has 3), the repeating-payments costs and timeline in Insights, receipt images, and a higher daily Auto Pay Agent send limit (300 instead of 80, checked on the server).
- **Not built:** priority relaying (there is no queue to prioritise), multi-wallet management and transaction caps. They need their own design first.

## Short answer

Packages can be done **without changing the contracts**. What changes is how a plan is paid for and how it is checked. The honest limit: without a contract, a plan is enforced by the app and Veil's server, not by the chain. That is fine for a product tier. It is not a trustless guarantee.

## What the plan has to respect

- Veil never holds user money. The plan fee is a payment from the user to a Veil-owned wallet, never a balance Veil keeps for them.
- Private amounts can't be read by a server. A payment from the private balance can't be used as proof of payment. A **public USDC transfer** can, because anyone can read it from the chain.
- The deployer wallet used by Arc Studio is shared and testnet-only. It must not be the treasury. The treasury address has to be one you own.
- The app runs on BNB Testnet with test money. Until mainnet, a plan is a rehearsal, so the screens should say so.

## Proposed tiers (prices are placeholders for you to set)

| | Free | Pro |
| --- | --- | --- |
| Send, receive, spending rules, Share proof (one payment) | Yes | Yes |
| Saved Auto-pay schedules | 3 | Unlimited |
| Goals | 3 | Unlimited |
| Sign once with the Auto Pay Agent | Limited per month | Unlimited |
| Share proof for several payments at once | No | Yes |
| Receipt images, monthly statements, CSV export | No | Yes |

Everything that exists today stays free for existing users while on testnet (grandfathered), so nobody loses a feature they already use.

## How a plan is paid (three options, one recommended)

1. **Recommended: pay once from your public balance, monthly or yearly.** The user taps Upgrade and sends public USDC to the treasury. Veil's server reads that transfer from the chain, checks the sender, amount and treasury, and records `{wallet, plan, validUntil, txHash}`. No contract, no allowance, no hidden pulls. A reminder appears before it ends.
2. **Automatic renewals.** The user gives an allowance to a collector wallet that pulls the fee each period. This works without a new contract but is a bigger trust ask, so I'd leave it for later.
3. **Fee-based.** Use the payroll contract's existing fee (capped at 1%, changed by the admin wallet, no code change). It only applies to payments under a spending rule, not quick sends, and it can't gate features, so it is a revenue option rather than a plan system.

## How a plan is checked

- **Server-checked (real):** the sign-once Auto Pay Agent routes, @username claims and the proof index look up the wallet's plan before acting.
- **App-checked (honest but bypassable):** schedule, goal and export limits. Someone who edits the app on their own device can get around these, which is acceptable for convenience features.
- **Storage:** the plan record sits in Veil's existing server store. It holds no amounts and no balances.

## What changes in the app

- A **Plan** card in Settings: current plan, valid until, Upgrade, receipt link.
- A calm upgrade sheet when a limit is hit, with the price and a single button.
- A "Pro" mark on gated actions, never a dead button.
- An admin view for owners to see plan counts, with no user balances.

## Decisions I need from you

1. The treasury wallet address (yours, not the shared deployer).
2. Tiers and prices, and whether to offer yearly.
3. Which features sit behind Pro (the table above is a starting point).
4. Whether the first release is a testnet rehearsal with no real charge.

## Suggested order

1. Plan record and server check, with a free "grant a plan" admin switch so the flow can be tested with no payment.
2. Plan card and upgrade sheet.
3. Payment verification from the chain.
4. Gate the chosen features and add the renewal reminder.
