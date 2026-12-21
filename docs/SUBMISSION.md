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

## Status at a glance

Ready for a testnet submission once the three open items below are done. Mainnet is out of scope for this entry and comes later.

| Check | Result |
| --- | --- |
| Contract deployed on BNB Smart Chain Testnet | Yes: `0xfF2AF9cece22cb658d1B626c9024588DF2E301C8`, block 149001503 |
| Source verified | Yes: exact match on [Sourcify](https://sourcify.dev/server/v2/contract/97/0xfF2AF9cece22cb658d1B626c9024588DF2E301C8) (creation and runtime), and the request was forwarded to BscScan |
| Contract tests | 35 passing. Homomorphic cost per payout is about 2.3M HCU, under the protocol caps |
| Live web demo | https://use-veil-privacy.vercel.app loads and is wired to the deployment (payroll address set on Vercel) |
| Public repository | https://github.com/mayor690/Veil (readable without sign-in) |
| Social card and icons | Open Graph, Twitter card, favicon, Apple icon and manifest all load on the live site |
| Onchain proof of real use | `paymentCount` is 2 and the owner wallet `0x5894…3c89` has one policy with 6 recipients. A full encrypted payout through the live cUSDCMock has succeeded |
| Mobile layout | Payouts overflow on narrow screens (the page zoomed out) is fixed in the code. Re-check on your phone after the next deploy |

## Required links

HackQuest asks for all four. Fill these in before you submit.

- [x] **Project codebase**: https://github.com/mayor690/Veil
- [x] **App website**: https://use-veil-privacy.vercel.app
- [ ] **X post**: post introducing Veil
- [ ] **Video pitch**: about 3 minutes

## Zama track requirements

- [x] Working deployment on BNB Smart Chain Testnet: `0xfF2AF9cece22cb658d1B626c9024588DF2E301C8` (source verified)
- [x] Live web demo that talks to that deployment
- [x] Smart contract and frontend code, with a README, [docs/PRIVACY_MODEL.md](PRIVACY_MODEL.md) and tests
- [ ] Three-minute video
- [ ] X thread or article

## Features beyond the core contract

These live in the app only and need no contract change.

- **Pay runs:** save a payroll once, run it in a tap, with weekly or monthly schedules, due reminders, preflight checks and retry
- **Payees:** a local address book with names shown across payouts, policies and activity
- **Limits health:** one decryption shows daily and weekly usage per policy, with near-limit warnings
- **Activity:** search, outcome filters and CSV export
- **Command palette:** Ctrl+K, with a More tab on mobile
- **Guided flow:** setup checklist, one-screen policy and payout creation, step-by-step transaction status

Payee names and pay runs are stored in the browser, per wallet. Mention that in the video so nobody is surprised.

## Before you submit

Open items, in order:

1. **Finish the end-to-end pass on the live site** with your funded wallet. Two paths have no proof onchain yet, and judges will look for them:
   1. Send one payout above the approval threshold, decrypt it, then approve it and show the recipient's balance change
   2. Share one payment with a second wallet using the auditor option, and decrypt it from that wallet
   Also run one payout over the daily limit to show it settles zero without reverting. Save the BscScan link for each.
2. **Push the latest fix and let Vercel redeploy**, then open Payouts on your phone to confirm the zoom is gone.
3. **Record the video and post the X thread**, then paste both links above.
4. **Optional but worth it:** add the live app link, the verified contract link and a screenshot of the Payouts and Policies pages to `README.md`. The README currently describes the contract and setup but does not mention pay runs, payees, limits health or the live URL.

Known limits to state plainly, because judges reward honesty about them:

- Recipient and agent addresses are public. Amounts, limits and outcomes are not
- An agent working with a recipient can probe limits by watching the recipient's balance (see the privacy model)
- Testnet only, unaudited. Mainnet comes later, after an independent audit and a fresh deployment

## Mainnet later (not part of this submission)

- Independent audit of `VeilPayroll`
- Deploy against Zama's mainnet confidential USDC when it is available on BNB Chain, and re-run the full test pass there
- Decide whether to move payee names and pay runs from the browser to an encrypted store so teams can share them
- Add networks one at a time through the chain registry in `lib/chains.ts`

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
