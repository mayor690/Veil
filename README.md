<div align="center">

# Veil

**Confidential payroll and agent payouts on BNB Chain.**
Every limit and every amount is encrypted onchain. Your agent pays inside your rules and never sees them.

![Status](https://img.shields.io/badge/status-testnet%20prototype-8d7cf0)
![Network](https://img.shields.io/badge/network-BNB%20Chain%20Testnet-e8b84a)
![Privacy](https://img.shields.io/badge/privacy-Zama%20FHE-1f1f1f)
![Tests](https://img.shields.io/badge/contract%20tests-35%20passing-6db597)


</div>

---

## Why Veil

Paying people onchain exposes everyone's salary. Anyone can read a payroll wallet and learn who earns what, how much a team spends, and when. Teams that want agents to run payouts also have to hand those agents a budget, and today that budget is public too.

Veil keeps payroll confidential and keeps the owner in control:

- **Limits are encrypted.** The daily limit, weekly limit and approval threshold are stored as ciphertext.
- **Amounts are encrypted.** A payout's amount, and whether it was paid, held or refused, are ciphertext too.
- **The contract enforces rules without seeing them.** It compares and adds encrypted numbers using fully homomorphic encryption (FHE) from [Zama](https://docs.zama.org/protocol), so no one learns a figure, not even the chain.
- **Agents can pay but can't peek.** An agent submits encrypted payouts. It can't read limits or outcomes.
- **Disclosure is a choice.** Give an auditor permission to decrypt one payment or one policy, and nothing else.

Built for the **Zama track** of the [BNB Privacy Hackathon](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon): confidential payroll and stablecoin payments on BNB Smart Chain Testnet.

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

1. **Fund.** Mint test USDC, shield it into confidential USDC (cUSDC), and authorize Veil as an operator. Veil never holds your funds. Each payout moves cUSDC straight from you to the recipient.
2. **Set policies.** For each group choose recipients (public), then daily and weekly limits and an approval threshold (encrypted in your browser before they leave it).
3. **Pay.** The owner or an approved agent submits an encrypted amount. The contract computes, on ciphertext, whether it fits what is left of both windows and whether it is above the threshold.
4. **Settle.**
   - Within limits and under the threshold: paid at once.
   - Above the threshold: held for you. Approve or decline it after decrypting.
   - Over a limit: settles zero. The call does **not** revert, because a revert would tell observers that a limit was hit.
5. **Decrypt.** Your wallet signs a decryption permit and the Zama relayer returns the values you are allowed to read.

### What is encrypted, and who can decrypt it

| Data | Public? | Who can decrypt |
| --- | --- | --- |
| Daily limit, weekly limit, approval threshold | Encrypted | Owner, plus auditors the owner grants |
| Spend so far today and this week | Encrypted | Owner, plus granted auditors |
| Payout amount | Encrypted | Owner, granted auditors. The recipient sees what they received in their own cUSDC balance |
| Payout outcome: paid, held, or refused | Encrypted | Owner, granted auditors |
| Owner, agent and recipient addresses | Public | Everyone |
| Policy name and group | Public | Everyone |
| That a payout happened, under which policy, and when | Public | Everyone |

The full threat model, including what leaks and what Veil does not protect against, is in [docs/PRIVACY_MODEL.md](docs/PRIVACY_MODEL.md).

## Live contracts

| Contract | Network | Address |
| --- | --- | --- |
| `VeilPayroll` | BNB Smart Chain Testnet (97) | [`0xfF2AF9cece22cb658d1B626c9024588DF2E301C8`](https://testnet.bscscan.com/address/0xfF2AF9cece22cb658d1B626c9024588DF2E301C8) |
| Confidential USDC (Mock), `cUSDCMock` | BNB Smart Chain Testnet (97) | [`0xbD875FBC6048461f703691793049Da082CeF9e78`](https://testnet.bscscan.com/address/0xbD875FBC6048461f703691793049Da082CeF9e78) |
| USDC (Mock), `USDCMock` | BNB Smart Chain Testnet (97) | [`0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC`](https://testnet.bscscan.com/address/0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC) |

`VeilPayroll` was deployed at block 149001503 in transaction [`0xc7cf…4a6f`](https://testnet.bscscan.com/tx/0xc7cf74667e7e324a54e75116759a92a1bfe27dded57eeec261166825752d4a6f).

The two token addresses come from [Zama's published testnet addresses](https://docs.zama.org/protocol/addresses/testnet/apps). Their symbols and the selectors Veil calls were checked against the live chain.

## Quick start

**Prerequisites:** Node.js 20+, npm, and [Foundry](https://getfoundry.sh) for the contract.

```bash
npm install
npm run dev          # http://localhost:3000, runs in demo mode with sample data
```

### Test the contract

```bash
npm run test:contracts
```

35 tests cover limits, rollovers, approvals, agent access, ACL rules and selective disclosure, using Zama's `@fhevm/forge` cleartext stack. Gas-metered homomorphic cost per payout is measured in the tests and stays under the protocol caps.

### Go live on BNB Chain Testnet

1. Get test BNB from the [BNB Chain faucet](https://www.bnbchain.org/en/testnet-faucet).
2. Deploy the contract from your own wallet. Keep the key in your shell, never in a committed file:
   ```bash
   export PRIVATE_KEY=0x…
   npm run deploy:bsc
   ```
3. Put the printed address in `.env` and restart the dev server:
   ```bash
   NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS=0x…
   ```
4. Open the app, connect your wallet, and go to **Payouts**: mint test USDC, shield it, authorize Veil, then create a policy and run a payout.

Without the address or a connected wallet on BNB Chain Testnet, every page shows clearly labelled sample data.

### Environment variables

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS` | Address of the deployed `VeilPayroll`. Optional: without it the app runs in demo mode. |
| `NEXT_PUBLIC_SITE_URL` | Public origin of the deployed app, so social cards use absolute URLs. Optional. |
| `PRIVATE_KEY` | Deployer key for `npm run deploy:bsc`. Set it in your shell only. |
| `AGENT_PRIVATE_KEY` | **Server only.** Bot wallet that signs automated `pay` txs. Never `NEXT_PUBLIC_`. |
| `CRON_SECRET` | Shared secret for `Authorization: Bearer …` on `/api/agent/run`. |
| `RPC_URL` | BNB Chain Testnet RPC (defaults to the public endpoint). |
| `VEIL_PAYROLL_ADDRESS` | Optional server override; falls back to `NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS`. |
| `AGENT_PAY_RUN_PATH` / `AGENT_PAY_RUN_JSON` | Pay-run config file path or inline JSON. |
| `AGENT_DRY_RUN` | Set to `1` to encrypt and preflight without sending txs. |
| `AGENT_STATE_PATH` | Idempotency file (default `.data/agent-runs.json`). |

### Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm run start` | Production build and server |
| `npm run typecheck` | Type-check the app |
| `npm run build:contracts` | Compile the contract |
| `npm run test:contracts` | Run the contract tests |
| `npm run deploy:bsc` | Deploy `VeilPayroll` to BNB Chain Testnet |

## Using an agent

An agent is any address the owner approves in **Payouts**. It calls `pay(owner, policyId, recipient, encryptedAmount, inputProof)` with an amount it encrypted for the Veil contract using the [Zama SDK](https://docs.zama.org/protocol/sdk/guides/encrypt-decrypt). The owner can pause the agent or all payouts at any time. See [`contracts/src/VeilPayroll.sol`](contracts/src/VeilPayroll.sol) for the full interface.

### Scheduled agent payroll

Chain transactions always need a signature. v1 uses an **agent key only** (never the owner key). Above-threshold payments still wait for the owner to `approvePayment` in the app.

**Setup**

1. Create a dedicated bot wallet. Fund it with test BNB for gas (not USDC for pays; those come from the owner's shielded balance).
2. In **Payouts → Payout agent**, paste the bot address and **Approve agent** (owner signs `setAgent`).
3. Copy [`config/pay-run.example.json`](config/pay-run.example.json) to `config/pay-run.json` (gitignored). Set `owner`, `policyId`, and `lines` (`recipient` + public `amount` string, e.g. `"250"`).
4. On the server / Vercel project env:
   ```bash
   AGENT_PRIVATE_KEY=0x…
   CRON_SECRET=long-random-string
   NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS=0x…
   # optional: AGENT_PAY_RUN_JSON='{"owner":"0x…","policyId":1,"lines":[…]}'
   ```
5. Trigger a dry run, then a real run:
   ```bash
   curl -X POST "$ORIGIN/api/agent/run?dryRun=1" \
     -H "Authorization: Bearer $CRON_SECRET"

   curl -X POST "$ORIGIN/api/agent/run" \
     -H "Authorization: Bearer $CRON_SECRET" \
     -H "Content-Type: application/json" \
     -d '{}'
   ```

**Scheduling**

- **Vercel Cron:** [`vercel.json`](vercel.json) hits `/api/agent/run` Mondays 09:00 UTC. Vercel sends the `CRON_SECRET` when configured for the project, or pass it via your own cron:
  ```bash
  # external cron
  0 9 * * 1 curl -X POST https://your.app/api/agent/run -H "Authorization: Bearer $CRON_SECRET"
  ```
- Idempotency key defaults to `owner:policyId:UTC-date` so the same day is not double-paid (stored under `.data/agent-runs.json` when the filesystem allows).

**Outcomes**

| Case | Result |
| --- | --- |
| Under threshold, within limits | Paid; recipient cUSDC increases |
| Over threshold | Pending until owner approves in Activity / Payouts |
| Not agent / paused / bad recipient | Skipped with a clear error in the JSON response |
| Agent out of gas | Line fails with a gas message |

Manual pay in the UI is unchanged. Automation never claims signature-less confirmation.

## Tech stack

- **Contract:** Solidity 0.8.24 on [Zama's FHEVM](https://docs.zama.org/protocol) (`@fhevm/solidity`), tested with Foundry and `@fhevm/forge`
- **Token:** ERC-7984 confidential tokens (Zama's `cUSDCMock`)
- **App:** Next.js 15, React 19, TypeScript, Tailwind CSS 4, viem
- **Encryption and decryption in the browser:** `@zama-fhe/sdk` with the hosted testnet relayer
- **Agent automation:** Node API route + Zama SDK encrypt, signed by `AGENT_PRIVATE_KEY`

## Project structure

```
contracts/src/        VeilPayroll.sol
contracts/test/       Foundry tests and a confidential token test double
contracts/script/     Deploy script for BNB Chain Testnet
app/                  Routes: landing, onboarding, dashboard, policies, payouts, activity, settings
app/api/agent/run     Protected cron endpoint for automated pay runs
components/live/      Pages backed by the contract (policies, activity, dashboard)
components/payouts/   Fund, pay and agent cards
lib/veil/             ABI, contract reads and writes, Zama SDK wrapper, agent-runner
config/               pay-run.example.json
docs/                 Privacy model and submission checklist
```

## Status and known limits

- **Testnet prototype.** Test tokens only. It has had an automated review and a test suite, not an independent audit. Do not use it with real funds.
- **Recipient addresses are public.** Veil hides amounts and limits, not who is paid.
- **Colluding agent and recipient.** An agent and a recipient working together can probe the limits by submitting chosen amounts and watching the recipient's balance. Keep recipient lists tight and agents trusted.
- **Audit grants are permanent** for the handles they cover. Changing a limit creates a new ciphertext that earlier grants do not cover.
- **Agent automation** still requires signatures from the agent key and owner approval for over-threshold payments.
- **Demo mode** keeps a sample treasury, sample activity and a sample "proof" so the product can be explored without a wallet. These are clearly labelled and never touch the chain.

## Roadmap

- [x] Encrypted policies, limits and approvals enforced in a smart contract
- [x] Confidential payouts in cUSDC from the owner's wallet
- [x] Agent role with no read access, pause switch, and selective disclosure
- [x] Responsive app for phones and desktops
- [x] Scheduled agent pay runs (server key + cron; owner still approves over-threshold)
- [ ] Stealth addresses to hide recipients
- [ ] Independent security audit
- [ ] Mainnet and more networks
