<div align="center">

# Veil

**Private payroll and payments on BNB Chain.**

Every limit and every amount is encrypted onchain. Your agent pays inside your rules and never sees the numbers.

[**Live app**](https://use-veil-privacy.vercel.app) · [BNB Privacy Hackathon (Zama track)](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon) · [Privacy model](docs/PRIVACY_MODEL.md)

![Status](https://img.shields.io/badge/status-testnet%20prototype-8d7cf0)
![Network](https://img.shields.io/badge/network-BNB%20Chain%20Testnet-e8b84a)
![Privacy](https://img.shields.io/badge/privacy-Zama%20FHE-1f1f1f)
![Tests](https://img.shields.io/badge/contract%20tests-35%20passing-6db597)

<img src="docs/dashboard.jpg" alt="Veil dashboard: encrypted treasury, policies, and recent payouts on BNB Chain Testnet" width="920" />

</div>

---

## Try it

| | |
| --- | --- |
| **App** | [https://use-veil-privacy.vercel.app](https://use-veil-privacy.vercel.app) |
| **Network** | BNB Smart Chain Testnet (chain id `97`) |
| **Video demo** | [https://youtu.be/QV_79soITU0](https://youtu.be/QV_79soITU0?si=nyY8Q8Nr8aWIrp5N) |
| **Screenshot** | [Dashboard](docs/dashboard.jpg) |

Connect a browser wallet (MetaMask, Rabby, Coinbase Wallet) or, on a phone, use WalletConnect or open Veil inside your wallet app. Without a wallet, or on the wrong network, pages show clearly labelled **demo** sample data so you can explore the product first.

---

## Why Veil

Onchain payroll is public by default. Anyone can read a company wallet and learn salaries, team spend, and payday timing. Teams that want agents to run payouts usually have to hand those agents a public budget as well.

Veil keeps payroll confidential while the owner stays in control:

- **Limits stay encrypted.** Daily limit, weekly limit, and approval threshold are ciphertext onchain.
- **Amounts stay encrypted.** Payout size and whether it was paid, held, or refused are ciphertext too.
- **The contract enforces rules without seeing them.** It compares and adds encrypted numbers with [Zama](https://docs.zama.org/protocol) fully homomorphic encryption (FHE). Observers do not learn the figures.
- **Agents can pay but cannot peek.** An approved agent submits encrypted payouts. It cannot read limits or outcomes.
- **Disclosure is optional.** Grant an auditor permission to decrypt one payment or one policy, and nothing else.
- **No account, no email.** Your own wallet signs everything, including decryption permits.

Built for the **Zama track** of the [BNB Privacy Hackathon](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon).

---

## How it works

```
Owner wallet ──encrypts limits──▶ VeilPayroll ◀──encrypted amount── Agent (or owner)
                                      │
                       checks limits on ciphertext
                                      │
                 confidentialTransferFrom (cUSDC, ERC-7984)
                                      ▼
                              Recipient wallet
```

1. **Add money.** The app gets test USDC, **shields** it into confidential cUSDC (your private balance), and authorizes Veil as an operator on your balance. Veil never holds your funds: each payment moves cUSDC straight from you to the recipient. **Withdraw** unshields it back to public Mock USDC.
2. **Spending rules (policies).** Choose public recipients, then encrypt daily and weekly limits and an approval threshold in the browser before they leave the device.
3. **Pay.** The owner or an approved agent submits an encrypted amount, from the UI, a pay run, or the scheduled agent API.
4. **Settle on ciphertext.**
   - Within limits and under the threshold: paid immediately.
   - Above the threshold: held for the owner. Approve or decline after decrypting.
   - Over a limit: settles to zero. The call does **not** revert, because a revert would leak that a limit was hit.
5. **Decrypt on demand.** Your wallet signs a decryption permit and the Zama relayer returns only values you are allowed to read.

### What is public and what is encrypted

| Data | Onchain visibility | Who can decrypt |
| --- | --- | --- |
| Daily and weekly limits, approval threshold | Encrypted | Owner, granted auditors |
| Spend so far (day and week) | Encrypted | Owner, granted auditors |
| Payout amount | Encrypted | Owner, granted auditors. Recipients see funds in their own cUSDC balance |
| Outcome (paid, held, refused) | Encrypted | Owner, granted auditors |
| Owner, agent, and recipient addresses | Public | Everyone |
| Policy label and category | Public | Everyone |
| That a payout happened, policy id, timestamp | Public | Everyone |

Full threat model: [docs/PRIVACY_MODEL.md](docs/PRIVACY_MODEL.md).

---

## Product tour

Veil is built to feel like a simple banking app. The app uses plain words: your **private balance**, **spending rules**, **auto-pay**, and **Share proof**. It follows your device's light or dark setting.

| Area | What you can do |
| --- | --- |
| **Home** | One private balance with **Add money**, **Send** and **Withdraw**. A "Needs your OK" strip when a payment is waiting, and your recent activity |
| **Send** | Pick a person (a saved name, `@handle`, or wallet address) and an amount. Your first payment sets up an "Everyday spending" rule for you. Switch to **Several people** to pay a group, import a spreadsheet, or save a schedule |
| **Activity** | Payments grouped by day with **Paid**, **Needs your OK** and **Not sent** status. Approve or decline held payments, **Share proof** of one payment, print a monthly statement, export CSV. A **Received** tab shows payments to you and a link to ask someone to pay you |
| **More → Spending rules** | Daily and weekly limits and the amount above which a payment needs your OK. Pause a rule, add or remove people |
| **More → Payees** | A local address book with names, roles and optional `@handles` |
| **More → Auto-pay** | Save a payment schedule (weekly, monthly or one-time) and run it in a tap, or let an auto-pay wallet send it. Preflight checks and retry included |
| **More → Insights** | Spending by day, how long your money lasts, and how close each rule is to its limits |
| **More → Settings** | Wallet and network, privacy options, and a short "How privacy works" |
| **Ask Veil** | A small assistant (from More, or the sparkle button on desktop). Ask for a summary, your balance, what needs your OK, your rules, payees, schedules, or a payment request link. "Pay @ada 2k" shows a confirmation, then sends after you sign. It never sends anything without your signature |

Also: a command palette (Ctrl+K or Cmd+K) and an eye icon in the header that hides or shows every amount.

After you connect your wallet and sign once, your private balance and recent amounts appear on their own. They stay visible for the browser session and are hidden again when you disconnect or switch wallet.

Payee names, `@handles` and saved schedules are stored **in your browser only**, per wallet. They never go onchain and are lost if you clear site data.

### Connecting a wallet

One picker lists every wallet installed in your browser. **WalletConnect** is available for phones when `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` is set, and on a phone with no wallet the picker offers links that open Veil inside MetaMask, Trust Wallet, or Coinbase Wallet. Veil reconnects the wallet you last used and forgets it when you disconnect. Email and Google sign-in is optional and off unless `NEXT_PUBLIC_PRIVY_APP_ID` is set. It creates an embedded wallet through Privy, so Privy links that email or Google account to the wallet. It is easier but less private, and the app says so. See the [privacy model](docs/PRIVACY_MODEL.md).

### Adding and withdrawing money

- **Add money** is one flow. If you hold less public test USDC than the amount, it first gets free test USDC. It then moves the amount to your private balance (`wrap` on the Zama confidential wrapper) and, if needed, lets Veil send payments from your balance for about 30 days. Your wallet asks you to confirm each step.
- **Withdraw** moves money from your private balance back to public Mock USDC (`unwrap`, public decryption, `finalizeUnwrap`) with the Zama SDK.

### Paying people

- **One person (quick send).** Sends straight from your private balance with a confidential token transfer. No spending rule is involved. Turn on "Use a spending rule" to send under a rule instead, which adds limits and asks for your OK on big payments. If you have no rule yet, an "Everyday spending" rule is created (up to $10,000 a day, $25,000 a week, your OK above $5,000). Quick sends are listed in Activity and on Home, and show up under "Quick sends to you" for the person paid.
- **Several people.** Choose people on a spending rule, then give everyone the same amount, split a total equally, or set custom amounts. Import rows from a spreadsheet (`@handle, amount` or `0x…, amount`) and save the list as a schedule.
- **How it is sent.** Every payment is its own private transaction. Choose **Confirm each** (one wallet confirmation per payment) or **Sign once**: you sign one free message and the auto-pay wallet sends them all and pays the network fee.
- **Needs your OK.** Payments above your limit wait for you in Activity.
- **Display currency.** Pick a currency with a flag (for example EUR, BRL, CNY, NGN, GHS). Balances and amounts are shown converted. Money and typed amounts stay USDC. Rates come from Chainlink FX price feeds (Ethereum mainnet), ECB reference rates via Frankfurter, and CoinGecko for currencies the other two do not cover, and are approximate.

---

## Live contracts (BNB Chain Testnet)

| Contract | Address |
| --- | --- |
| `VeilPayroll` | [`0xfF2AF9cece22cb658d1B626c9024588DF2E301C8`](https://testnet.bscscan.com/address/0xfF2AF9cece22cb658d1B626c9024588DF2E301C8) |
| Confidential USDC (Mock) `cUSDCMock` | [`0xbD875FBC6048461f703691793049Da082CeF9e78`](https://testnet.bscscan.com/address/0xbD875FBC6048461f703691793049Da082CeF9e78) |
| USDC (Mock) `USDCMock` | [`0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC`](https://testnet.bscscan.com/address/0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC) |

Deploy transaction: [`0xc7cf…4a6f`](https://testnet.bscscan.com/tx/0xc7cf74667e7e324a54e75116759a92a1bfe27dded57eeec261166825752d4a6f) (block `149001503`). The `VeilPayroll` source is verified on [Sourcify](https://sourcify.dev/server/v2/contract/97/0xfF2AF9cece22cb658d1B626c9024588DF2E301C8) as an exact match.

Token addresses match [Zama's published testnet apps](https://docs.zama.org/protocol/addresses/testnet/apps).

---

## Quick start (local)

**Prerequisites:** Node.js 20+, npm, and [Foundry](https://getfoundry.sh) if you work on the contract.

```bash
git clone https://github.com/mayor690/Veil.git
cd Veil
npm install
cp .env.example .env.local   # optional: set NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS to go live
npm run dev                  # http://localhost:3000
```

Until a payroll address is set, the app runs in demo mode with sample data.

### Contract tests

```bash
npm run test:contracts
```

35 tests cover limits, window rollovers, approvals, agent access, ACL rules, and selective disclosure, using Zama's `@fhevm/forge` cleartext stack. Homomorphic cost per payout is measured in the tests and stays under the protocol caps.

### Deploy your own payroll (optional)

1. Get test BNB from the [BNB Chain faucet](https://www.bnbchain.org/en/testnet-faucet).
2. Deploy from your own wallet. Keep the key in your shell, never in a committed file:
   ```bash
   export PRIVATE_KEY=0xYourDeployerKey
   npm run deploy:bsc
   ```
3. Point the app at the printed address in `.env.local`:
   ```bash
   NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS=0xYourDeployedAddress
   NEXT_PUBLIC_SITE_URL=https://your-app.example
   ```
4. Restart `npm run dev`, connect a wallet on BNB Chain Testnet, open **Payouts**, then mint, shield, authorize, create a policy, and pay.

---

## Agent automation

Chain transactions always need a signature. Automation uses a **dedicated agent key**, never the owner key. The agent can only pay allowed recipients inside the owner's encrypted limits, and over-threshold payments still wait for the owner to approve in the app.

### One-time setup

1. Create a bot wallet and fund it with **test BNB for gas** (payouts still come from the owner's shielded cUSDC).
2. In the app: **Payouts → Agent access**, paste the bot address (or tap **Use this wallet** if the server already has one), then **Approve agent**. The owner signs `setAgent`.
3. Set the server environment on your host (never `NEXT_PUBLIC_` for secrets):
   ```bash
   AGENT_PRIVATE_KEY=0xYourBotWalletKey
   CRON_SECRET=a-long-random-string
   NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS=0xYourDeployedAddress
   # optional: RPC_URL=https://bsc-testnet.bnbchain.org
   ```

### Sign once, from the app

With the agent approved and funded, the **Sign once** option in a pay run or multi-person payout asks for a single free signature. The server checks it is fresh, matches the exact payment list, and matches the current onchain payment count (so an old request cannot be replayed), then the agent wallet sends each payment. `GET /api/agent/status` reports whether the server agent is configured and has gas. It never returns the key.

### Scheduled runs

For payroll that runs without anyone opening the app, describe the run in a file:

```bash
cp config/pay-run.example.json config/pay-run.json
```
```json
{
  "name": "Weekly salaries",
  "owner": "0xYourOwnerTreasury",
  "policyId": 1,
  "lines": [
    { "recipient": "0xRecipientOne", "amount": "250" },
    { "recipient": "0xRecipientTwo", "amount": "100" }
  ]
}
```

or set it inline with `AGENT_PAY_RUN_JSON`. You can also export a ready-made pack from **Pay runs**. Then trigger it:

```bash
# Dry run: encrypt and preflight only (no transactions)
curl "https://use-veil-privacy.vercel.app/api/agent/run?dryRun=1" \
  -H "Authorization: Bearer $CRON_SECRET"

# Live run
curl -X POST "https://use-veil-privacy.vercel.app/api/agent/run" \
  -H "Authorization: Bearer $CRON_SECRET" \
  -H "Content-Type: application/json" \
  -d '{}'
```

The runner encrypts each amount with the Zama SDK, calls `pay` as the agent, and reports a result per line. It skips with a reason if payouts are paused, the wallet is not an approved agent, or a recipient is not allowed, and it flags an agent wallet that is out of gas. An idempotency key (`owner:policyId:UTC-date`) stops the same day being paid twice when the host can keep state.

- **Vercel Cron:** [`vercel.json`](vercel.json) calls `/api/agent/run` on Mondays at 09:00 UTC. Vercel sends the `CRON_SECRET` as a Bearer token. Change the schedule there.
- **Any other scheduler** that can send the Bearer token works the same way.

| Outcome | What happens |
| --- | --- |
| Under threshold, within limits | Paid; recipient cUSDC increases |
| Over threshold | Pending until the owner approves in Activity |
| Not an agent, paused, or bad recipient | Skipped, with the reason in the response |
| Agent out of gas | That line fails with a clear gas message |

---

## Environment variables

| Variable | Scope | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS` | Public | Deployed `VeilPayroll`. Empty means demo mode |
| `NEXT_PUBLIC_SITE_URL` | Public | Canonical origin for absolute social-card URLs |
| `NEXT_PUBLIC_PRIVY_APP_ID` | Public | [Privy](https://dashboard.privy.io) app ID that turns on "Continue with Google or email" (an embedded wallet). Empty hides the option |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | **Secret** | Optional. Turns on encrypted contact backup so names and @handles survive clearing the browser and work on a new device. Use a free [Upstash Redis](https://upstash.com) database. Vercel KV's `KV_REST_API_URL` / `KV_REST_API_TOKEN` also work. Without it, contacts stay in the browser, with file export and import. The server only stores encrypted data |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | Public | [Reown](https://dashboard.reown.com) project ID that enables WalletConnect. Empty hides the option |
| `PRIVATE_KEY` | Shell only | Deployer key for `npm run deploy:bsc` |
| `AGENT_PRIVATE_KEY` | Server | Bot key that signs automated and "Sign once" payments |
| `CRON_SECRET` | Server | Bearer token for `/api/agent/run` |
| `RPC_URL` | Server | BNB Chain Testnet RPC override |
| `VEIL_PAYROLL_ADDRESS` | Server | Optional override of the public payroll address |
| `AGENT_PAY_RUN_PATH` / `AGENT_PAY_RUN_JSON` | Server | Pay-run file path or inline JSON for scheduled runs |
| `AGENT_DRY_RUN` | Server | `1` encrypts and preflights only |
| `AGENT_STATE_PATH` | Server | Idempotency file (default `.data/agent-runs.json`) |

See [`.env.example`](.env.example). Only public values use the `NEXT_PUBLIC_` prefix. Keys and secrets stay server-side or in your shell.

---

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm run start` | Production build and server |
| `npm run typecheck` | TypeScript check |
| `npm run build:contracts` | Compile Solidity |
| `npm run test:contracts` | Foundry tests |
| `npm run deploy:bsc` | Deploy `VeilPayroll` to BNB Chain Testnet |

---

## Tech stack

| Layer | Stack |
| --- | --- |
| Contract | Solidity 0.8.24, [Zama FHEVM](https://docs.zama.org/protocol) (`@fhevm/solidity`), Foundry and `@fhevm/forge` |
| Token | ERC-7984 confidential tokens (Zama `cUSDCMock` and `USDCMock`) |
| App | Next.js 15, React 19, TypeScript, Tailwind CSS 4, viem |
| Wallets | Injected wallets (EIP-6963) and WalletConnect, loaded on demand |
| Client crypto | `@zama-fhe/sdk` with the hosted testnet relayer (encrypt, decrypt, shield, unshield) |
| Agent | Next.js API routes, server-side Zama encryption, `AGENT_PRIVATE_KEY` |

---

## Project structure

```
contracts/src/           VeilPayroll.sol
contracts/test/          Foundry tests and a confidential token test double
contracts/script/        Deploy script (BNB Chain Testnet)
app/                     Routes: dashboard, payouts, runs, policies, payees, activity, received, settings
app/api/agent/           run (scheduled), pay (signed one-time run), status (agent readiness)
components/live/         Contract-backed UI: dashboard, policies, activity, spend chart
components/payouts/      Pay, multi-person pay, CSV import, fund and agent cards
components/runs/         Pay-run editor and executor
components/payees/       Address book
lib/veil/                ABI, config, reads and writes, Zama helpers, agent runner and auth
lib/wallet.ts            Wallet discovery, WalletConnect, reconnect
config/                  pay-run.example.json
docs/                    Privacy model, submission checklist, screenshots
```

---

## Status and limits

- **Testnet prototype.** Test tokens only. There are automated tests and an internal review, but this is **not** an independent security audit. Do not use it with real funds.
- **Recipient addresses are public.** Veil hides amounts and limits, not who is paid.
- **A colluding agent and recipient** can probe limits by choosing amounts and watching the recipient's balance. Keep recipient lists tight and agents trusted.
- **Audit grants** cover only the ciphertexts they were given. Changing a limit creates a new ciphertext that earlier grants do not cover.
- **The agent key lives on your server.** It can only pay inside the owner's encrypted policies, but whoever holds it can send those allowed payments. Use a separate low-value wallet.
- **Browser-only data.** Payee names and saved pay runs are not backed up or synced.
- **Demo mode** is labelled and never touches the chain.

---

## Roadmap

- [x] Encrypted policies, limits, and approvals in a smart contract
- [x] Confidential cUSDC payouts from the owner's wallet
- [x] Shield and unshield via Zama confidential wrappers
- [x] Agent role with no read access, pause switch, selective disclosure
- [x] Multi-person payouts, CSV import, saved pay runs, payees and `@handles`
- [x] One-signature runs and scheduled agent pay runs (owner approves over-threshold)
- [x] Wallet picker with WalletConnect and automatic reconnect
- [x] Responsive app (desktop and mobile)
- [x] Video demo and product screenshots
- [ ] Stealth addresses to hide recipients
- [ ] Encrypted, shareable storage for payees and pay runs
- [ ] Independent security audit
- [ ] Mainnet and additional networks

---

## Links

- **Live app:** [https://use-veil-privacy.vercel.app](https://use-veil-privacy.vercel.app)
- **Repo:** [github.com/mayor690/Veil](https://github.com/mayor690/Veil)
- **Hackathon:** [BNB Privacy Hackathon](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon)
- **Zama docs:** [docs.zama.org/protocol](https://docs.zama.org/protocol)
