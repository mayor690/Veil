# BNB Privacy Hackathon: submission checklist

Track: **Zama, Confidential Onchain Finance** (confidential payroll and stablecoin payments on BNB Smart Chain Testnet).
Window: 15 December 2026 to 15 January 2027 (23:59 UTC). Rewards are announced on 22 January 2027.

Zama holds developer office hours on Tuesday 22 December 2026 at 10:00 UTC. Bring questions about the cUSDC operator flow and decryption permits.

## What judges look for

| Criterion | Where Veil answers it |
| --- | --- |
| Use case | Private payroll and agent payouts: salaries stop being public, agents get a budget they can't read |
| Confidentiality design | [docs/PRIVACY_MODEL.md](PRIVACY_MODEL.md): what is encrypted, who can decrypt, what leaks |
| Functionality | Fund, policy, encrypted pay, hold and approve, decrypt, audit grant, all on BNB Chain Testnet |
| User experience | Responsive app. Encrypted values show as veils, and decrypting is one wallet signature |
| Mainnet readiness | 35 contract tests, HCU measured under protocol caps, a stated threat model, and an audit on the roadmap |

## Required links

HackQuest asks for all four. Fill these in before you submit.

- [ ] **Project codebase**: public repository link
- [x] **App website**: https://agentic-veil.vercel.app
- [ ] **X post**: post introducing Veil
- [ ] **Video pitch**: about 3 minutes

## Zama track requirements

- [x] Working deployment on BNB Smart Chain Testnet: `0xfF2AF9cece22cb658d1B626c9024588DF2E301C8`
- [x] Live web demo that talks to that deployment (`NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS` set on Vercel)
- [ ] Smart contract and frontend code with documentation
- [ ] Three-minute video
- [ ] X thread or article

## Before you submit

1. Deploy: `export PRIVATE_KEY=0x… && npm run deploy:bsc`. Save the address and the deployment block.
2. Run one full pass in the app with a funded wallet and fix anything that surprises you:
   1. Payouts: mint, shield, authorize
   2. Policies: create a policy with one recipient you control
   3. Payouts: run a payout under the threshold, one over the daily limit, and one above the threshold
   4. Activity: decrypt, approve the held payment, share one payment with a second wallet and decrypt it there
3. Put the contract address, one transaction hash per step above, and the repository link in the README.
4. Deploy the web app and set `NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS` in the host's environment.

## Suggested 3-minute video

1. **0:00** The problem: a payroll wallet shows everyone's salary. Show a block explorer.
2. **0:30** Create a policy. Point out that the limits are encrypted before leaving the browser.
3. **1:00** Run a payout. Show the explorer: the amount and outcome are ciphertext.
4. **1:30** Run one over the limit. It does not revert, and nobody can tell from outside. Decrypt to show it paid zero.
5. **2:00** Run one above the threshold. Decrypt, approve, and show the recipient's balance change.
6. **2:30** Share one payment with an auditor wallet. Close with the privacy model and known limits.

## Suggested X thread

1. The problem and what Veil does, in one sentence.
2. A screen recording of the first payout, with the explorer view.
3. What stays encrypted, and who can decrypt it.
4. The honest limits: public recipients, colluding agent and recipient, testnet only.
5. Links: code, app, contract on BscScan.
