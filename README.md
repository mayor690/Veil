<div align="center">

# Veil

**Private agent payroll on BNB Chain.**
Set the rules once. Let your agent pay. Reveal or prove only what you choose.

![Status](https://img.shields.io/badge/status-early%20demo-8d7cf0)
![Network](https://img.shields.io/badge/network-BNB%20Chain%20Testnet-e8b84a)
![Next.js](https://img.shields.io/badge/Next.js-15-000000)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6)

Built with [Arc Studio](https://studio.arc.io)

</div>

---

## Overview

Veil lets a team hand routine payments to an agent without handing over a blank check. You write policies (who can be paid, how much per day and per week, and the amount above which the agent must ask you first), and the agent works inside them. Amounts and recipients stay hidden behind a "veil" until you decide to reveal them, and you can generate a proof that a payment followed policy without exposing the figures.

> **Early demo.** Veil runs on BNB Chain Testnet. Treasury figures, payments and proofs are sample data, no real funds move, and onchain privacy and proofs are not built yet. See [What works today](#what-works-today).

## Features

| Area | What you get |
| --- | --- |
| **Policies** | Create, edit, pause and resume spending rules with daily, weekly and approval limits, for employees, contractors, agents or specific addresses. |
| **Approvals** | Payments above a policy threshold wait for you. Approve or decline them from the activity feed. |
| **Privacy by default** | Every amount and recipient sits behind a veil. Reveal one item, or all values at once, and auto-hide when you leave the tab. |
| **Proofs** | Choose which facts to disclose. Anything left unchecked stays out of the proof. |
| **Wallet and network** | Connect a browser wallet, switch to (or add) BNB Chain Testnet, and see your real test balance. |
| **Mobile and desktop** | A bottom tab bar and bottom-sheet forms on phones, a sidebar and side sheets on larger screens. |

## What works today

| Working in the demo | Planned |
| --- | --- |
| Policy builder with validation | Policy enforcement in a smart contract |
| Approve or decline flow | Encrypted amounts and recipients onchain |
| Reveal and hide, with auto-hide | Proofs a third party can verify |
| Wallet connect, network switch, test balance | More networks |
| Local persistence in your browser | Server-side storage and team accounts |

## Networks

Veil runs on **BNB Smart Chain Testnet** (chain ID 97, gas in tBNB). Network details live in one file, `lib/chains.ts`, so new networks can be added without touching the UI. Other chains are planned and are shown as "planned" in the app.

Need test funds? Use the [BNB Chain testnet faucet](https://www.bnbchain.org/en/testnet-faucet).

## Tech stack

- [Next.js 15](https://nextjs.org) (App Router) and React 19
- TypeScript
- Tailwind CSS 4
- Framer Motion and Recharts
- Lucide icons and Geist fonts
- Browser wallet through the standard `window.ethereum` provider

## Getting started

**Prerequisites:** Node.js 20 or newer and npm.

```bash
# install dependencies
npm install

# start the dev server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

| Script | Purpose |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Create a production build |
| `npm run start` | Run the production build |
| `npm run typecheck` | Type-check the project |

### Environment variables

None.

## Trying the demo

1. Open the landing page and choose **View demo** to load sample policies, or **Set up your agent** to go through onboarding.
2. In **Activity**, approve or decline the payment marked "Needs approval".
3. Use **Reveal values** in the header to see hidden figures. They hide again when you leave the tab.
4. Open **Generate proof** on any payment and choose which facts to disclose.
5. Connect a wallet from the header. If it is on another network, Veil offers to switch to BNB Chain Testnet.

## Project structure

```
app/                  Routes: landing, onboarding, dashboard, policies, activity, settings
components/           UI, grouped by feature (activity, dashboard, landing, policies, ui)
lib/chains.ts         Network registry (BNB Chain Testnet today)
lib/wallet.ts         Wallet connection and network switching
lib/use-wallet.ts     Shared wallet state for the header, dashboard and settings
lib/store.ts          Local, browser-only persistence
lib/activity.ts       Sample activity and approval handling
```

## Security notes

- Veil never asks for a seed phrase or private key. It only requests your address and, if needed, a network switch.
- Policies and settings are kept in your browser's local storage for the demo. Real policy data should not be stored this way.
- Hiding values in the interface is a display feature. Real privacy requires encrypting data before it reaches the client, which is on the roadmap.

## Roadmap

- [x] Policy builder, approvals, reveal and proof flows
- [x] Responsive layout for phones and desktops
- [x] Wallet connect, network switch and test balance on BNB Chain Testnet
- [ ] Policy enforcement in a smart contract
- [ ] Encrypted amounts and recipients
- [ ] Verifiable proofs
- [ ] Additional networks
