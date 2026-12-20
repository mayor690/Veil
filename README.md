<div align="center">

# Veil

**Confidential payroll and agent payouts on BNB Chain.**

Every limit and every amount is encrypted onchain. Your agent pays inside your rules and never sees the numbers.

[**Live app**](https://use-veil-privacy.vercel.app) · [BNB Privacy Hackathon (Zama track)](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon) · [Privacy model](docs/PRIVACY_MODEL.md)

![Status](https://img.shields.io/badge/status-testnet%20prototype-8d7cf0)
![Network](https://img.shields.io/badge/network-BNB%20Chain%20Testnet-e8b84a)
![Privacy](https://img.shields.io/badge/privacy-Zama%20FHE-1f1f1f)
![Tests](https://img.shields.io/badge/contract%20tests-35%20passing-6db597)

<img src="docs/dashboard.jpg" alt="Veil dashboard — encrypted treasury, policies, and recent payouts on BNB Chain Testnet" width="920" />

</div>

---

## Try it

| | |
| --- | --- |
| **App** | [https://use-veil-privacy.vercel.app](https://use-veil-privacy.vercel.app) |
| **Network** | BNB Smart Chain Testnet (chain id `97`) |
| **Video demo** |[https://youtu.be/QV_79soITU0?si=nyY8Q8Nr8aWIrp5N](https://youtu.be/QV_79soITU0?si=nyY8Q8Nr8aWIrp5N)|
| **Screenshot** | [Dashboard](docs/dashboard.jpg) |

Open the app in a browser wallet (MetaMask, Rabby, or in-app browser). Without a wallet, or on the wrong network, pages show clearly labelled **demo** sample data so you can explore the product offline.

---

## Why Veil

Onchain payroll is public by default. Anyone can read a company wallet and learn salaries, team spend, and payday timing. Teams that want agents to run payouts usually have to hand those agents a public budget as well.

Veil keeps payroll confidential while the owner stays in control:

- **Limits stay encrypted.** Daily limit, weekly limit, and approval threshold are ciphertext onchain.
- **Amounts stay encrypted.** Payout size and whether it was paid, held, or refused are ciphertext too.
- **The contract enforces rules without seeing them.** It compares and adds encrypted numbers with [Zama](https://docs.zama.org/protocol) fully homomorphic encryption (FHE). Observers do not learn the figures.
- **Agents can pay but cannot peek.** An approved agent submits encrypted payouts. It cannot read limits or outcomes.
- **Disclosure is optional.** Grant an auditor permission to decrypt one payment or one policy, and nothing else.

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

1. **Fund.** Mint test USDC, **shield** it into confidential cUSDC, and authorize Veil as an operator on your balance. Veil never custody funds. Each payout moves cUSDC straight from you to the recipient. You can **unshield** cUSDC back to public Mock USDC when you need it.
2. **Set policies.** Choose public recipients, then encrypt daily / weekly limits and an approval threshold in the browser before they leave the device.
3. **Pay.** The owner or an approved agent submits an encrypted amount (from the UI, a pay run, or the scheduled agent API).
4. **Settle on ciphertext.**
   - Within limits and under the threshold: paid immediately.
   - Above the threshold: held for the owner. Approve or decline after decrypting.
   - Over a limit: settles to zero. The call does **not** revert (a revert would leak that a limit was hit).
5. **Decrypt on demand.** Your wallet signs a decryption permit; the Zama relayer returns only values you are allowed to read.

### What is public vs encrypted

| Data | Onchain visibility | Who can decrypt |
| --- | --- | --- |
| Daily / weekly limits, approval threshold | Encrypted | Owner, granted auditors |
| Spend so far (day / week) | Encrypted | Owner, granted auditors |
| Payout amount | Encrypted | Owner, granted auditors. Recipients see funds in their own cUSDC balance |
| Outcome (paid / held / refused) | Encrypted | Owner, granted auditors |
| Owner, agent, recipient addresses | Public | Everyone |
| Policy label and category | Public | Everyone |
| That a payout happened, policy id, timestamp | Public | Everyone |

Full threat model: [docs/PRIVACY_MODEL.md](docs/PRIVACY_MODEL.md).

---

## Product tour

| Area | What you can do |
| --- | --- |
| **Dashboard** | Live or demo treasury view, recent payments, policy usage |
| **Policies** | Create and update encrypted limits; manage recipients and pause state |
| **Payouts** | Mint test USDC, shield / unshield, authorize Veil, manual pay, approve agent |
| **Runs** | Build multi-recipient pay runs and execute them line by line (each line is its own encrypted tx) |
| **Activity** | Pending approvals, decrypt handles, selective audit grants |
| **Received** | Recipient view: confidential balance + inbound Veil payments |
| **Settings** | Wallet, network, local privacy defaults |

Mobile bottom sheets are sized for phones (~74% viewport) with scrollable bodies so long forms stay usable.

### Funding flow (Payouts → Add funds)

1. **Mint** free Mock USDC on testnet.
2. **Shield** public USDC into cUSDC (`wrap` on the Zama confidential wrapper).
3. **Authorize** Veil as operator for ~30 days so `pay` can move cUSDC from you.
4. **Unshield** (optional): convert cUSDC back to public Mock USDC via the Zama SDK (`unwrap` → public decryption → `finalizeUnwrap`). Decrypt your confidential balance only when you want to; the UI does not force it on load.

### Manual pay and pay runs

- **Pay** encrypts the amount in the browser, then calls `pay(owner, policyId, recipient, handle, proof)`.
- **Runs** queue several lines and confirm each wallet signature in order. Under-threshold lines settle without a second owner action; over-threshold lines show up as pending in Activity.

---

## Live contracts (BNB Chain Testnet)

| Contract | Address |
| --- | --- |
| `VeilPayroll` | [`0xfF2AF9cece22cb658d1B626c9024588DF2E301C8`](https://testnet.bscscan.com/address/0xfF2AF9cece22cb658d1B626c9024588DF2E301C8) |
| Confidential USDC (Mock) `cUSDCMock` | [`0xbD875FBC6048461f703691793049Da082CeF9e78`](https://testnet.bscscan.com/address/0xbD875FBC6048461f703691793049Da082CeF9e78) |
| USDC (Mock) `USDCMock` | [`0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC`](https://testnet.bscscan.com/address/0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC) |

Deploy tx: [`0xc7cf…4a6f`](https://testnet.bscscan.com/tx/0xc7cf74667e7e324a54e75116759a92a1bfe27dded57eeec261166825752d4a6f) (block `149001503`).

Token addresses match [Zama’s published testnet apps](https://docs.zama.org/protocol/addresses/testnet/apps).

---

## Quick start (local)

**Prerequisites:** Node.js 20+, npm, and [Foundry](https://getfoundry.sh) if you work on the contract.

```bash
git clone https://github.com/mayor690/Veil.git
cd Veil
npm install
npm run dev          # http://localhost:3000 — demo mode until a payroll address is set
```

### Contract tests

```bash
npm run test:contracts
```

35 tests cover limits, rollovers, approvals, agent access, ACL, and selective disclosure using Zama’s `@fhevm/forge` cleartext stack.

### Deploy your own payroll (optional)

1. Get test BNB from the [BNB Chain faucet](https://www.bnbchain.org/en/testnet-faucet).
2. Deploy (keep the key in the shell, not in git):
   ```bash
   export PRIVATE_KEY=0x…
   npm run deploy:bsc
   ```
3. Point the app at the printed address:
   ```bash
   # .env.local
   NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS=0x…
   NEXT_PUBLIC_SITE_URL=https://agentic-veil.vercel.app
   ```
4. Restart `npm run dev`, connect a wallet on BNB Chain Testnet, open **Payouts**, then mint → shield → authorize → policy → pay.

---

## Agent automation

Chain transactions always require a signature. Automation uses a **dedicated agent key** only (never the owner key in v1). Over-threshold payments still wait for the owner to approve in the app. Nothing is signature-less.

### One-time setup

1. Create a bot wallet and fund it with **test BNB for gas** (pays still come from the owner’s shielded cUSDC).
2. In the app: **Payouts → Payout agent** → paste the bot address → **Approve agent** (owner signs `setAgent`).
3. Copy the example pay-run and fill real addresses:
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
4. Server / Vercel environment (never `NEXT_PUBLIC_` for secrets):
   ```bash
   AGENT_PRIVATE_KEY=0x…
   CRON_SECRET=long-random-string
   NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS=0x…
   # optional: AGENT_PAY_RUN_JSON='{"owner":"0x…","policyId":1,"lines":[…]}'
   # optional: RPC_URL=https://bsc-testnet.bnbchain.org
   # optional: AGENT_DRY_RUN=1
   ```

### Trigger a run

```bash
# Dry run: encrypt + preflight only
curl -X POST "https://agentic-veil.vercel.app/api/agent/run?dryRun=1" \
  -H "Authorization: Bearer $CRON_SECRET"

# Live run
curl -X POST "https://agentic-veil.vercel.app/api/agent/run" \
  -H "Authorization: Bearer $CRON_SECRET" \
  -H "Content-Type: application/json" \
  -d '{}'
```

The runner:

- Encrypts each amount with the Zama SDK for `VeilPayroll`
- Calls `pay(owner, policyId, recipient, encryptedAmount, inputProof)` as the agent
- Skips / reports errors if paused, not an agent, recipient not allowed, or the tx fails
- Uses an idempotency key `owner:policyId:UTC-date` so the same day is not double-paid when state can be stored

### Scheduling

- **Vercel Cron:** [`vercel.json`](vercel.json) schedules `POST /api/agent/run` (Mondays 09:00 UTC by default). Protect the route with `CRON_SECRET`.
- **External cron:** any scheduler that can send the Bearer token works the same way.

| Outcome | What happens |
| --- | --- |
| Under threshold, within limits | Paid; recipient cUSDC increases |
| Over threshold | Pending until owner approves in Activity |
| Not agent / paused / bad recipient | Skipped; reason in JSON |
| Agent out of gas | Line fails with a clear gas message |

Manual pay and UI pay runs stay fully usable beside automation.

---

## Environment variables

| Variable | Scope | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS` | Public | Deployed `VeilPayroll`. Empty → demo mode |
| `NEXT_PUBLIC_SITE_URL` | Public | Canonical origin (e.g. `https://agentic-veil.vercel.app`) for social cards |
| `PRIVATE_KEY` | Shell only | Deployer for `npm run deploy:bsc` |
| `AGENT_PRIVATE_KEY` | Server | Bot key that signs automated `pay` txs |
| `CRON_SECRET` | Server | `Authorization: Bearer …` for `/api/agent/run` |
| `RPC_URL` | Server | BNB Chain Testnet RPC |
| `VEIL_PAYROLL_ADDRESS` | Server | Optional override of the public payroll address |
| `AGENT_PAY_RUN_PATH` / `AGENT_PAY_RUN_JSON` | Server | Pay-run file path or inline JSON |
| `AGENT_DRY_RUN` | Server | `1` = encrypt and preflight only |
| `AGENT_STATE_PATH` | Server | Idempotency file (default `.data/agent-runs.json`) |

See [`.env.example`](.env.example).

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
| Contract | Solidity 0.8.24, [Zama FHEVM](https://docs.zama.org/protocol) (`@fhevm/solidity`), Foundry + `@fhevm/forge` |
| Token | ERC-7984 confidential tokens (Zama `cUSDCMock` / `USDCMock`) |
| App | Next.js 15, React 19, TypeScript, Tailwind CSS 4, viem |
| Client crypto | `@zama-fhe/sdk` + hosted testnet relayer (encrypt, decrypt, shield/unshield) |
| Agent automation | Node API route, server-side Zama encrypt, `AGENT_PRIVATE_KEY` |

---

## Project structure

```
contracts/src/           VeilPayroll.sol
contracts/test/          Foundry tests + confidential token double
contracts/script/        Deploy script (BNB Chain Testnet)
app/                     Routes (dashboard, policies, payouts, runs, activity, received, settings)
app/api/agent/run        Protected cron endpoint for automated pay runs
components/live/         Contract-backed UI (dashboard, policies, activity, secrets)
components/payouts/      Fund (mint/shield/unshield), pay, agent cards
components/runs/         Pay-run editor and executor
lib/veil/                ABI, config, reads/writes, Zama helpers, agent-runner
config/                  pay-run.example.json
docs/                    Privacy model and submission notes
```

---

## Status and limits

- **Testnet prototype.** Test tokens only. Automated tests and review exist; this is **not** an independent security audit. Do not use with real funds.
- **Recipient addresses are public.** Veil hides amounts and limits, not who is paid.
- **Colluding agent + recipient** can probe limits by choosing amounts and watching balances. Keep recipient lists tight and agents trusted.
- **Audit grants** stick to the handles they cover. Changing a limit creates a new ciphertext earlier grants do not cover.
- **Automation** still needs agent signatures; over-threshold pays need the owner in the app.
- **Demo mode** is labelled and never touches the chain.

---

## Roadmap

- [x] Encrypted policies, limits, and approvals in a smart contract
- [x] Confidential cUSDC payouts from the owner’s wallet
- [x] Shield and unshield via Zama confidential wrappers
- [x] Agent role with no read access, pause switch, selective disclosure
- [x] Responsive app (desktop + mobile sheets)
- [x] Scheduled agent pay runs (server key + cron; owner approves over-threshold)
- [x] Video demo and product screenshots
- [ ] Stealth addresses to hide recipients
- [ ] Independent security audit
- [ ] Mainnet and additional networks

---

## Links

- **Live app:** [https://agentic-veil.vercel.app](https://agentic-veil.vercel.app)
- **Repo:** [github.com/mayor690/Veil](https://github.com/mayor690/Veil)
- **Hackathon:** [BNB Privacy Hackathon](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon)
- **Zama docs:** [docs.zama.org/protocol](https://docs.zama.org/protocol)
