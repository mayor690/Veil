<div align="center">

# Veil

**Private payroll and payments on BNB Chain.**

Every limit and every amount is encrypted onchain. Your Auto Pay Agent only sends what you signed or scheduled, inside your rules, and never sees an amount.

[**Live app**](https://use-veil-privacy.vercel.app) · [BNB Privacy Hackathon (Zama track)](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon) · [Privacy model](docs/PRIVACY_MODEL.md) · [Planned contract changes](docs/CONTRACT_CHANGES.md)

![Status](https://img.shields.io/badge/status-testnet%20prototype-8d7cf0)
![Network](https://img.shields.io/badge/network-BNB%20Chain%20Testnet-e8b84a)
![Privacy](https://img.shields.io/badge/privacy-Zama%20FHE-1f1f1f)
![Tests](https://img.shields.io/badge/contract%20tests-334%20passing-6db597)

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

## The Privacy Problem with Onchain Payroll

**The problem.** Payroll onchain is public: anyone can read a company wallet and learn salaries and payday timing. Teams that want an agent to run payouts also have to hand it a public budget.

**What Veil does about it.** Spending limits, the approval threshold, running totals and every payout amount are encrypted onchain with [Zama FHE](https://docs.zama.org/protocol). The contract checks limits by comparing and adding **ciphertexts**, so it enforces rules it cannot read. Going over a limit settles to zero instead of reverting, because a revert would reveal that a limit was hit. An approved agent can submit payments but cannot read limits or outcomes. Disclosure is opt-in, one payment or one rule at a time, with an expiry.

**Where to look**

| | |
| --- | --- |
| The encrypted logic | [`contracts/src/VeilPayroll.sol`](contracts/src/VeilPayroll.sol) and its [design doc](contracts/VeilPayroll-design.md) |
| The optional sign-once contract | [`contracts/src/VeilRelay.sol`](contracts/src/VeilRelay.sol) and its [design doc](contracts/VeilRelay-design.md): you sign one typed request, the chain checks it, an Auto Pay Agent pays the fee. No owner, no pause, no upgrade, holds no funds |
| Tests | **334 passing across 15 suites**, including fuzz and invariant tests (funds conserved, nothing held at rest, replay and tamper checks). Run `forge test` |
| Privacy model and limits | [docs/PRIVACY_MODEL.md](docs/PRIVACY_MODEL.md), [Status and limits](#status-and-limits) |
| Live contracts | [Live contracts](#live-contracts-bnb-chain-testnet), all verifiable on BscScan |

**A two-minute path in the live app**

1. Connect a wallet, then **Add money**. Test USDC is shielded into a private balance.
2. **More → Spending rules**: make a rule. Daily and weekly limits are encrypted in your browser before they leave it.
3. **Send** to one person, or **Several people** (no rule needed). Open **Activity** and tap the eye: amounts are hidden until you choose to reveal them.
4. **Share proof** of one payment with an expiry. **Activity → Proofs you shared** shows the countdown and lets you extend or end it.
5. **More → Auto Pay Agent**: switch on the optional wallet that sends what you signed and pays the network fee, without ever seeing an amount.
6. Sign in on a second device: your contacts and saved pay runs come back from an encrypted backup the server cannot read.

This is a testnet prototype with an internal review and static analysis, not an independent audit.

---

## Why Veil

Onchain payroll is public by default. Anyone can read a company wallet and learn salaries, team spend, and payday timing. Teams that want agents to run payouts usually have to hand those agents a public budget as well.

Veil keeps payroll confidential while the owner stays in control:

- **Limits stay encrypted.** Daily limit, weekly limit, and approval threshold are ciphertext onchain.
- **Amounts stay encrypted.** Payout size and whether it was paid, held, or refused are ciphertext too.
- **The contract enforces rules without seeing them.** It compares and adds encrypted numbers with [Zama](https://docs.zama.org/protocol) fully homomorphic encryption (FHE). Observers do not learn the figures.
- **Agents can pay but cannot peek.** An approved agent only submits what you signed or scheduled, as encrypted payouts. It sees who is paid and when, because that is public, but never an amount, and it cannot read limits or outcomes.
- **Disclosure is optional.** Grant an auditor permission to decrypt one payment or one policy, and nothing else.
- **Sign in your way.** Bring your own wallet (nothing ties it to an email or Google account), or use Google or email for an easier start through an embedded wallet. Either way, the wallet signs everything, including decryption permits.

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

1. **Add money.** The app gets test USDC and **shields** it into confidential cUSDC (your private balance). When you first pay under a spending rule or run auto-pay, it also authorizes Veil as an operator on your balance (about 30 days, revocable in Settings). Veil never holds your funds: each payment moves cUSDC straight from you to the recipient. **Withdraw** unshields it back to public Mock USDC.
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
| **Home** | One private balance with **Add money**, **Send** and **Withdraw**, shown in your display currency. A greeting for the time of day in your device language ("Good morning, Ben Amaka", from the name in your profile, which is part of the contacts backup). A "Needs your OK" strip when a payment is waiting, a short set-up checklist for new accounts, and your recent activity. Tap any row for the full receipt |
| **Send** | Pick a recent person or search by saved name, `@handle` or wallet address, then enter an amount in USDC or in your local currency. Got a payment request? Paste the link (or just an address) into the box on Send, into **Received → Pay a request**, or into the search box. Veil fills in the person and amount for you to review. You can't send money to your own wallet, and your own request link is refused. A receipt follows, with **Send another**. Your first payment sets up an "Everyday spending" rule for you. Switch to **Several people** to pay a group, import a spreadsheet, or save a schedule |
| **Activity** | Payments grouped by day with **Paid**, **Needs your OK** and **Not sent** status. Approve or decline held payments, **Share proof** of one payment, print a monthly statement, export CSV. A **Received** tab shows payments to you, with two small actions: **Request money** (make a link to get paid) and **Pay a request** (paste one you were sent) |
| **More → Spending rules** | Daily and weekly limits and the amount above which a payment needs your OK. Pause a rule, add or remove people. When you make a rule or a schedule, search your saved payees by name or `@username`, not only by wallet address |
| **More → Payees** | An address book with names, roles and optional `@handles`, with encrypted backup, file export and import (see below) |
| **More → Auto-pay** | Save a payment schedule (weekly, monthly or one-time) and run it in a tap, or let an Auto Pay Agent send it. Preflight checks and retry included. Your saved runs are in the encrypted backup, so they come with you to a new device |
| **More → Auto Pay Agent** | One page for the optional Auto Pay Agent: its status and gas, a short setup (allow the wallet, allow sends, allow shielding), what it can and can't do, a pause switch, and an advanced box for your own wallet. Auto-pay shows a small notice so you always see it is on |
| **More → Insights** | Spending by day, how long your money lasts, and how close each rule is to its limits |
| **More → Settings** | Four tabs. **Account** (wallet details, profile, contacts backup, sign out). **Security** (security activity, sending permission, privacy). **Preferences** (display currency, appearance, notifications, auto-pay). **About** (what is private and public, network and contract addresses, help, reset) |
| **More → Help** | Plain answers to common questions, a button that copies support details (no balances or amounts), and a link to report an issue |
| **Ask Veil** | A small assistant (from More, or the sparkle button on desktop). Ask for a summary, your balance, what needs your OK, your rules, payees, schedules, or a payment request link. "Pay @ada 2k" shows a confirmation, then sends after you sign. It never sends anything without your signature |

Also: a command palette (Ctrl+K or Cmd+K), an eye icon in the header that hides or shows every amount, a light and dark theme (follows your device or your choice), and a prompt on phones to add Veil to your Home Screen. Once installed, it stops asking.

After you connect your wallet and sign once, your private balance and recent amounts appear on their own. They stay visible for the browser session and are hidden again when you disconnect or switch wallet.

Payee names, `@handles`, your display name and saved pay runs are stored **in your browser**, per wallet. They never go onchain. To keep them after clearing site data or on a new device, turn on the **encrypted backup** (below), or use Export and Import.

### Demo mode, and never mixing it with a real wallet

Sample data appears only when someone chooses it ("View demo" on the landing page, or "Explore with sample data" on the welcome screen). A small banner says so, and signing in switches it off. Anyone else without a wallet is sent to the sign-in welcome, and a connected wallet always sees its own data: a loader while it arrives, or a plain message with a way forward ("Switch to BNB Smart Chain Testnet", or "Couldn't reach the network. Try again"), never sample data. One pure rule (`lib/veil/app-mode.ts`) decides this and a single gate in the app layout enforces it, so a page cannot show sample data to a signed-in person by accident.

### Signing in

Sign-in is one sheet. **Continue with Google or email** comes first (when `NEXT_PUBLIC_PRIVY_APP_ID` is set): it creates an embedded wallet through Privy, with nothing to install. Below it, **wallets are found automatically**, the way a desktop app does it. Installed wallets appear by name ("Detected in this browser"), and one **Connect a wallet** row uses **WalletConnect** (`NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`) to reach any other wallet app, by QR code on a computer or a wallet picker on a phone. There is no long list of wallets you don't have. Only on a phone with no wallet detected and no WalletConnect does a small "Open in a wallet app" row appear. Veil reconnects the wallet you last used and signs you out when you choose Sign out.

- **Google or email only.** Set `NEXT_PUBLIC_LOGIN_MODE=social` to hide the wallet section and offer only Google and email. It applies only when Google and email sign-in is set up.
- **Privacy trade-off.** With your own wallet, nothing ties Veil to an email or Google account. Google and email sign-in is easier but less private: Privy links that account to the wallet, and whoever can recover the account can reach the wallet. The app says so. Signed-in Google or email users get a "Recover your account" card with a private-key export. See the [privacy model](docs/PRIVACY_MODEL.md).

### Adding and withdrawing money

- **Add money** is one flow. If you hold less public test USDC than the amount, it first gets free test USDC. It then moves the amount to your private balance (`wrap` on the Zama confidential wrapper). Your wallet may ask you to confirm each step. Veil only asks for permission to send from your balance (about 30 days) when you first pay under a spending rule or run auto-pay, and you can turn it off in Settings → Security.
- **Withdraw** moves money from your private balance back to public Mock USDC (`unwrap`, public decryption, `finalizeUnwrap`) with the Zama SDK. It waits and retries if the privacy network has not caught up with your latest transaction.
- **Public balance is the doorway.** Money coming in from outside Veil (another wallet, an exchange, later a card, a bank or a bridge) always lands in your **public balance** first. **Add money → Receive** shows your wallet address as a QR code and text for that. Then **Add money → My wallet → Use all** moves it to your private balance. In the other direction, **Withdraw** moves money from your private balance to your public balance, and nothing else. Private balance only ever interacts with the public balance, inside the app. Sending public USDC out to an external wallet or an exchange is a public-balance action too: open **Withdraw**, and under your public balance tap **Send out**. It never touches your private balance directly. Card and bank buying and selling are optional extras (see the last section). Bridge is labelled "Soon".
- **Networks.** `lib/chains.ts` lists the networks this build knows. `NEXT_PUBLIC_NETWORK` picks one (only BNB Chain Testnet today). On a real-money network the app never offers test money: Add money only moves USDC you already hold, and a banner reminds you that transactions can't be undone. No real-money network is configured yet. Adding one needs an independent review and audit first.
- **Tokens.** Private tokens are listed in `lib/veil/tokens.ts`. Today there is one (cUSDC). With more than one, Add money, Withdraw and quick send show a token picker. Spending rules and auto-pay stay on the token the payroll contract was built for.

### Paying people

- **One person (quick send).** Sends straight from your private balance with a confidential token transfer. No spending rule is involved. Turn on "Use a spending rule" to send under a rule instead, which adds limits and asks for your OK on big payments. If you have no rule yet, an "Everyday spending" rule is created (up to $10,000 a day, $25,000 a week, your OK above $5,000). Quick sends are labelled **Sent** (payments under a rule or Auto-pay are **Paid**) and are listed in Activity and on Home, and show up under "Quick sends to you" for the person paid.
- **Several people.** Optional, like quick send: no spending rule is needed. The page reads in three numbered steps. **1. Who are you paying?** Search a name, `@username` or wallet address, import a spreadsheet (the small file button), or tap people from your saved payees (a tidy grid with a tick on the ones you picked). **2. How much?** Pick **Same for all**, **Split a total** or **Custom**. **3. Check and send** lists everyone with an editable amount, the total, and who is included. Free is limited to 3 people, and tapping a fourth shows what Pro adds. Everyone is paid straight from your private balance. A wallet that can approve several calls together (batched calls) asks you once for everyone, and any other wallet asks once per person. Turn on **Spending rule** to pay under a rule's limits instead, and to save the list as a schedule.
- **How it is sent.** Every payment is its own private transfer. Without a rule, one tap sends them all and your wallet confirms once if it supports batched calls, otherwise once per person. Under a rule on the v2 contract, up to 3 people go in one confirmation (the privacy network limits how much one transaction may compute: on the live contract 4 people fit and 5 fail, so Veil keeps to 3 and the scheduled runner halves a call if it is still too big), and anyone not yet on the rule takes one extra confirmation each. **Sign once** (rule payments only): you sign one free message and the Auto Pay Agent sends them all and pays the network fee.
- **Needs your OK.** Payments above your limit wait for you in Activity.
- **Display currency.** Pick a currency with a flag (for example EUR, BRL, CNY, NGN, GHS). Balances and amounts are shown converted. Money and typed amounts stay USDC, and every dollar field (goals, spending rule limits, budgets, per-person amounts) shows what it is worth in your currency as you type. Rates come from Chainlink FX price feeds (Ethereum mainnet), ECB reference rates via Frankfurter, and CoinGecko for currencies the other two do not cover, and are approximate.

### Network fee sponsorship (testnet)

On the test network Veil can top up a wallet with test BNB so a brand-new wallet (a Google or email wallet starts with none) can get going. It is deliberately narrow now:

- **One small setup top-up.** The first time a wallet needs it, Veil sends exactly what the whole first-time setup costs (allow the Auto Pay Agent, allow sends, allow shielding, get test money, shield): a few hundredths of a cent of test BNB, never a round number. It happens once per wallet.
- **One per account, not per wallet.** For Google and email sign-ins, Veil checks the sign-in token on its server (no extra package) and gives each account one setup top-up, however many wallets it makes. A new wallet is free to make, a new Google account is not. Set `SETUP_REQUIRE_SIGNIN=true` for strict mode, where only Google and email sign-ins get the free setup top-up and wallet-only visitors bring their own test BNB. Wallets without a sign-in still get it by default, behind the limits below.
- **Hard to farm.** The setup and Pro-payment top-ups each have their own small daily pool (`SETUP_GAS_BUDGET`, default 0.1 test BNB; `PLAN_GAS_BUDGET`, default 0.05), a few per network address a day, and one at a time per wallet. Optionally add a free **Cloudflare Turnstile** check (`TURNSTILE_SECRET_KEY` and `NEXT_PUBLIC_TURNSTILE_SITE_KEY`): it is invisible for most people, shows a small puzzle only to visitors who look automated, and is asked only when a top-up would really be sent.
- **After that, only two things.** Getting money in (test money, the allowance, Shield) and renewing sending permission, which only your own wallet can do. Everything else is paid by the Auto Pay Agent (see below) or by you.
- **You still sign every transaction.** The top-up only sends test BNB to the wallet that asked, from a separate key that can do nothing else. Wallets with 0.02 test BNB or more are never topped up. Past a limit, or if anything fails, the app carries on and you pay the fee.
- **Kill switch.** `SPONSORSHIP_ENABLED=false` turns it off. `SPONSOR_PRIVATE_KEY` (a dedicated test wallet), `SPONSORSHIP_DAILY_TX_LIMIT` (default 12) and `SPONSORSHIP_DAILY_GAS_BUDGET` (default 0.5) control it. It needs the same storage keys as contact backups.

Sponsorship improves the first-run experience, not privacy, and it is a testnet convenience: a fee-paying relayer on mainnet would need a paymaster and smart wallets.

### App lock

**More → Settings → Security → App lock** adds a PIN screen (4 or 6 digits) when you open Veil or come back after being away (right away, 1, 5 or 15 minutes). Face ID, fingerprint or your device unlock can be added as a faster way in, and the PIN always works too. Five wrong tries start a wait that grows up to five minutes. **Lock app** is also in the wallet menu. Be clear about what it is: a screen lock for this device, so a stranger holding your unlocked phone cannot just read it. It does not encrypt anything and it is not a wallet password. The PIN is stored only as a salted hash on this device, never sent anywhere, and a forgotten PIN cannot be recovered: you sign out, which removes the lock.

### Share proof for a whole spending rule

On **Spending rules**, each rule has a **Share proof** button. Choose who to share with and a period (all, last 30 days or 7 days). Veil shares every payment made under that rule, then gives you one link. The person opens a single receipt that lists everyone who was paid, with each amount, the total, the period and the rule name, shown in their own display currency with the dollar value underneath. The contract shares one payment at a time, so this asks for one confirmation per payment (up to 40). If it stops partway, run it again and it carries on where it left off. A payment that wasn't shared with that wallet shows "No access" instead of an amount.

### Automatic restore on a new device

After clearing your browser or signing in on a new phone, Veil brings your things back on its own. Your **@username** returns straight away with no sign-in, because it is in the public directory. Your **contacts and saved pay runs** come back from your encrypted backup. With a Google or email sign-in this is silent. With a wallet app it asks you to sign once, and if you decline it won't ask again for a day. The backup is encrypted with a key only your wallet can make, so the server only ever holds scrambled data. For Google and email sign-ins, backup also switches itself on the first time you have contacts, so your next device just works. It needs the storage keys, and wallets that sign differently each time can use Export and Import instead.

### Showing one amount on its own

Each card in Activity, Received and Quick sends has a small eye. It shows that one amount, and hides it again, while the eye in the header stays off. Nothing else is revealed. The header eye still shows or hides everything, and turning it off puts single amounts away too, as does leaving the app.

### Plans: Free and Pro

Two plans, no contract involved. They are switched on only when an owner sets a **treasury wallet** in the owner panel (Plans). Until then, or if the storage is unavailable, **nothing is gated** and every feature works for everyone. Clear the treasury and the app goes back to normal at once.

| | Free ($0) | Pro ($5 a month, or $48 a year by default) |
| --- | --- | --- |
| Private balance and transfers | Yes, one person, or up to **3 people** at a time | Up to **25 people** at a time |
| Spending rules and limits | Yes | Yes |
| Who pays the network fee | You, from your own wallet. For now Veil still tops up setup and getting money in | The **Auto Pay Agent** can ("Sign once") and pays your fees up to a daily cap |
| Automatic payments and schedules | No | Yes, run by the Auto Pay Agent |
| Share proof | One payment at a time, up to **7 days** | Whole rule at once, 30 days or no expiry |
| Savings goals, repeating-cost insights, receipt images | 3 goals | Unlimited, plus the rest |
| Stealth Addresses | | Early access (when it ships) |

- **Paying.** Pro is paid with a public token transfer to the treasury. The server reads the transaction from the chain, so a made-up hash does nothing, and each transaction counts once. Pro lasts 30 days or a year and never renews by itself. On the test network it costs free test USDC.
- **Network fees when buying Pro.** Anyone buying or renewing Pro gets the network fee for that payment covered (getting test money and the one transfer), even on Free. It is built to be worth nothing to a spammer: the top-up is only what those two calls cost, a wallet gets one at a time and the next only after a payment the server verified on the chain (or 24 hours), each network address gets a few a day, and it draws on its own small daily pool (`PLAN_GAS_BUDGET`, default 0.05 test BNB) that can never use up the normal fee budget.
- **What stays free for everyone.** The first-time setup top-up and, for now, the ongoing top-ups for getting money in and renewing permission; getting test money with your own wallet, spending rules, quick sends, Share proof for one payment, and every safety control (pause, end access, withdraw). Later, set `PLAN_PRO_ONLY_GAS=true` to make ongoing top-ups a Pro extra: Free wallets then see a prompt to upgrade instead.
- **Running your own agent** (the Export pack and "use your own Auto Pay Agent") is Pro in the app, and both are hidden or locked for Free. The contract itself has no idea about plans, so a technical person could still allow their own wallet directly on the contract and run a bot from their own server. That uses none of Veil's servers, and anything it sends is still held to that person's own spending rules, so it is not blocked.
- **Where it is enforced.** On the server: the Auto Pay Agent (sign-once sends, shares and test money through it, signed runs and the scheduled keeper). In the app: the number of people per send and the proof choices, which are direct wallet actions a server can't see. A Free wallet sees locked items with a small Pro mark that open the plan sheet.
- **Owner tools.** Set the treasury and prices, give a wallet Pro time for testing, or end it (Owner panel, Plans).

### Owner panel

`/admin` is a read-first panel for you, the owner. It shows what is configured, today's network-fee budget, the relayer and Auto Pay Agent balances, and a log of what owners did, with kill switches for **network fee sponsorship**, **buying USDC** and **new @username claims**. A switch can only turn a feature off on top of its normal settings, and it takes effect within seconds. It never shows keys, user balances or amounts, and it cannot move money.

- **Automatic payments.** The panel shows the last check, and for any schedule that did not run, its number and why. **Run now** checks and runs everything that is due right away, instead of waiting for the daily job (the contract decides what is due).
- **Who can open it.** Only the wallet addresses in `ADMIN_ADDRESSES` (comma separated). `OWNER_ADDRESS` counts too. One signature from an owner wallet opens it for an hour. It is not linked from the app, and it needs the storage keys.
- **Limits and keys** (fee limits, budgets, provider keys) are still changed in your environment settings. Editing them from the panel would mean storing secrets in the app, and I'd rather keep them out.

### Expiry on a single payment, and the previous contract

- **Share proof** on one payment offers **No expiry, 7 days or 30 days** on the v2 contract, the same choices as sharing a whole spending rule. The older contract cannot carry an expiry, so the choice is hidden there.
- **Activity → Previous contract** lists payments you made on the earlier contract, read-only, below the current ones. You can decrypt each amount with your wallet. Nothing there can send, approve or share. See `NEXT_PUBLIC_VEIL_PREVIOUS_PAYROLL_ADDRESS`.

### Sign once, auto-pay pays the fee (optional)

An optional second way to pay network fees. Everything is still your decision and your signature: the Auto Pay Agent only carries what you signed to the chain and pays the fee.

- **What it covers.** Quick send, sending to several people, **Share proof** (one payment or many, and extending or ending a share), **Add money** (shielding, and getting test money on the test network), and **Withdraw** (including finishing the withdrawal).
- **How it works.** For sends, Shield and Withdraw you sign one typed request that fixes every detail: who, which encrypted amounts, the exact USDC amount for Shield, a one-time number and a deadline of 10 minutes. A small contract, `VeilRelay` (`contracts/src/VeilRelay.sol`), checks the signature and does exactly that, once. It has no owner, no pause and no upgrade, and it holds no funds. Amounts are encrypted on your device for the relay, so the Auto Pay Agent and the server never see them. Withdraw can only pay yourself. A free message signature covers getting test USDC.
- **Setup (once).** **Auto-pay, then Auto Pay Agent, then "Sign once, auto-pay pays the fee"** has one button that allows the Auto Pay Agent, lets the relay send for 30 days at a time, and lets it pull up to 10,000 USDC for Shield (only the exact amount you sign each time). Each item can be turned off.
- **Choosing per action.** Every screen that supports it shows **Auto-pay · sign once** or **I pay the fee**. Your choice is remembered on this device.
- **Not covered, by design.** Spending rules and schedules, approving or declining payments waiting for your OK, changing the Auto Pay Agent, bank cash outs, naira top-ups, and Transak. Renewing sending permission also stays with your own wallet, because the token only accepts it from you.
- **Network fees.** Veil's relayer now gives one first-time setup top-up per wallet (sized for the whole setup), then covers only getting money in (test money, allowance, Shield) and renewing sending permission. All other ongoing fees are paid by the Auto Pay Agent or by you.
- **Safety checks on the server.** It only relays for wallets that allowed the Auto Pay Agent onchain and have not paused it. It simulates each call first, so a wrong signature or a missing permission costs nothing, and rate limits apply.

### Collapsible Activity sections

Every block on **Activity** has a tappable heading with a count: Cash outs, Proofs you shared, Quick sends, Needs your OK and each day. **Collapse all** and **Expand all** sit above the sections. Quick sends and Proofs you shared start closed so the page opens on your payments, and your choice is remembered on this device. Today and yesterday start open, older days start closed, and a search or filter opens whatever it finds.

### Proofs you shared

**Activity → Proofs you shared** lists who you have shared payment proofs with, how many payments, and a live countdown to the soonest expiry ("6 days left"). It turns amber under two days, and tapping a row shows each payment's own countdown. A share can't be taken back onchain, so the expiry is what ends it: Veil stops showing the amount after that time. When a share has under a day left, the bell shows "{name} loses access soon" (and a quiet notice while Veil is open), and tapping it opens this card. Open a row to **+7 days**, **+30 days** or **End access now** for everything shared with that person. These work by sharing again with a new end time (one confirmation per 25 payments), and Veil honors the latest time. The list is built from shares made on this device, and the older contract can't carry an expiry, so there it just says "Shared".

### Contract fee, skipped lines and the admin wallet

- **Fee.** When the contract charges a fee (0% today, never above 1%), payments under a spending rule show it on top of the amount, and the balance check counts it. Quick sends never pay it.
- **Automatic payments.** The Automatic button is disabled while the admin has paused new schedules. A schedule shows a warning when someone on it is no longer on its spending rule (that line is skipped), and shows progress when a run is only partly paid.
- **Share expiry.** After you share a payment, each "Already shared" chip shows the time left and the date it ends.
- **Owner panel → Payroll contract.** Shows the fee, any fee change waiting, the admin wallet and whether new schedules are paused. Only the contract's admin wallet sees the controls to propose or apply a fee and to pause new schedules.

### Shared with me, and proof links

**Share proof** already lets you give one payment's amount to another wallet. That wallet now has somewhere to open it:

- **Activity → Shared with me** lists the payment proofs shared with the connected wallet. Each row says "Proof from …" and "Shared with you", never "Received", and opening one never moves money or changes a balance.
- **`/proof/<payment number>`** is a link to one proof. After you share, **Copy proof link** gives you that link. Anyone can open the page, but only a wallet you shared the payment with can unlock the amount. Anyone else sees "This wallet doesn't have access". A visitor who is not signed in is asked to sign in first.
- **How it works.** The contract already records every share in an `AuditGranted` event and keeps the decrypt permission in its access list, so no contract change was needed. The app finds shares from that event, and from a small index (the same storage as contact backups) that only holds payment numbers. The server adds an entry only after it reads the transaction itself and sees the event, so it cannot be faked, and it never sees an amount. Without storage keys the app still finds recent shares straight from the chain.
- **Unchanged:** the owner's Activity, the recipient's Received tab and payment-request links.

### Where your money went

**More → Insights** has a monthly breakdown by person or by spending rule, with a month picker, the total, and how it compares with last month. It counts only amounts you can already see, and says how many are still private.

### Pay by scanning

On Send, and in **Received → Pay a request**, a scan button next to Paste opens the camera. Point it at a Veil request QR or at someone's wallet QR (like the one in **Add money → Receive**). It fills in Send, and you review everything before anything is sent. It uses the browser's built-in QR reader where there is one and a small fallback otherwise, and the video never leaves your phone. Your own code is refused.

### Request QR

**Received → Request money** can show your request link as a QR code that someone can scan with their phone camera.

### Public handles and your @username

Your @username is your name in Veil. It replaces any display name in the greeting, avatar, wallet menu and Settings.

In **More → Settings → Account → Your @username** (or the **Claim your @username** step in Home's setup card) you can claim `@yourname` so people can pay a name instead of pasting an address. Your wallet signs a short plain message, and Veil's directory stores the handle, your address and the proof. **Handles are never written onchain.** Payments, events and transaction data still show only wallet addresses, and anyone who knows your handle can look up your address through Veil.

- Handles are 3 to 20 characters: lowercase letters, numbers and underscores. Some words (admin, veil, support and others) are reserved.
- One handle per wallet, one wallet per handle. Claiming a new one releases the old one. You can release yours at any time (your wallet signs that too).
- On Send, typing `@beno` that isn't one of your payees looks it up, fills in the address, keeps `@beno` in the box and shows the wallet underneath. The header search box finds `@beno` too and opens Send filled in. Home, Activity and receipts then say `@beno` instead of the wallet address (remembered on your device). You still review and sign the payment. If nobody has claimed it, Veil says so and offers to save the person as a payee when they share an address. Ask Veil's "Pay @beno 50" works the same way.
- Request links you create include your public handle for display. The link still carries your address, and the payer's app warns if the handle belongs to a different wallet.
- You can keep a handle private: it stays on your devices and in your encrypted backup, and is not in the directory.
- It uses the same storage as contact backups (`UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`, or Vercel KV). Without it, the handle card says public handles aren't set up and everything else keeps working.

### Save & earn (coming soon)

**More → Save & earn** is an honest product shell. It shows "Coming soon", says private yield is planned for when confidential vaults are live on this network, and has an optional "Notify me" switch saved on your device only. There is no rate, no vault and no deposit button, and nothing on the page sends a transaction. Veil will not claim encrypted savings yield until a real confidential vault exists on BNB Chain (Zama or an equivalent). Your private balance, Send, payroll, handles and backup work exactly as before. The switch that turns the page live is `EARN_LIVE` in `lib/veil/earn.ts`, and it should only change after a real vault is wired in and reviewed.

### Receipts, statements and sharing proof

- **Receipts.** Send, Add money and Withdraw finish with a receipt card. Tapping a payment anywhere shows its full receipt (who, amount, status, date, reference, and a BscScan link for quick sends), with Share receipt.
- **Monthly statements.** Pick a month in Activity, then print or save a PDF, or download a spreadsheet. Quick sends are included.
- **Share proof.** Let one person see one payment, or one policy. Nothing else is opened up. This cannot be undone onchain.

### Notifications

- **In the app.** The bell lists payments that need your OK, auto-pay that is due, a low-balance warning before a schedule runs, and private payments you received. Each item also appears once as a calm message. A payment alert never includes the amount.
- **Browser notifications.** Optional (Settings → Preferences). They fire while Veil is open or in the background. There is no push server yet, so nothing arrives when the app is closed.

### Encrypted backup (contacts and saved pay runs)

Your payees, display name and saved pay runs are encrypted in the browser with a key made from a signature only your wallet can produce, then stored by `/api/book`. The server only ever holds scrambled bytes. Signing in with the same wallet on a new device restores everything. If both sides changed, both are kept, and for a run changed in two places the newest wins.

- **What a pay run holds.** A name, how often it repeats, the next date, a spending-rule number, and the people and amounts you typed. That is the only thing added to the backup, and it is inside the encrypted bytes. Spending-rule limits, encrypted amounts onchain and who may approve what are never stored in the app, so they can't be in a backup. Automatic (onchain) schedules already live on the chain and come back by themselves; the backup restores the saved run that links to them.
- **Old backups keep working.** A backup made before runs were added loads as before, and your runs are added to it the next time it saves.
- **Export and Import** (a JSON file) always work, with no server, and carry your runs too.
- **Set up.** It needs a small key-value store (`UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`, or Vercel KV). Without one, the card says backup is not set up. If your wallet signs differently each time, a backup can't be unlocked on another device, and the app checks for this when you turn it on.

### Install on your phone

Veil is a web app you can add to your Home Screen. On Android and Chrome the prompt installs it. On iPhone it shows the Share steps. The prompt appears on Home until you install, and waits a week after "Not now". On iPhone, a Safari tab cannot tell that the Home Screen app exists, so it may ask again there. The app itself never does.

---

## Live contracts (BNB Chain Testnet)

| Contract | Address |
| --- | --- |
| `VeilPayroll` v2 (schedules, batch share, fee hook) | [`0x94B9548861De13e4781101Eb89Ec08015478b0b4`](https://testnet.bscscan.com/address/0x94B9548861De13e4781101Eb89Ec08015478b0b4) |
| `VeilRelay` (optional sign-once, auto-pay-pays-the-fee paths) | [`0x7f94007D40aDcDC3363431747e01570446779813`](https://testnet.bscscan.com/address/0x7f94007D40aDcDC3363431747e01570446779813) |
| `VeilPayroll` v1 (previous) | [`0xfF2AF9cece22cb658d1B626c9024588DF2E301C8`](https://testnet.bscscan.com/address/0xfF2AF9cece22cb658d1B626c9024588DF2E301C8) |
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

334 tests (15 suites) cover limits, window rollovers, approvals, agent access, ACL rules, selective disclosure, schedules, the contract fee, and the sign-once relay (signatures, replay and tamper checks, reentrancy, fuzz and invariants). The payroll tests use Zama's `@fhevm/forge` cleartext stack, and homomorphic cost per payout is measured in them and stays under the protocol caps.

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

- **Automatic payments (v2 contract):** on a spending-rule schedule, tap **Automatic**. The contract keeps the schedule, and your Auto Pay Agent runs it on each due date with no signature. [`vercel.json`](vercel.json) calls `/api/agent/tick` daily at 09:30 UTC. Vercel's free plan allows daily jobs; for faster runs point any scheduler at `/api/agent/tick` with the same `CRON_SECRET`.
- **Vercel Cron:** [`vercel.json`](vercel.json) also calls `/api/agent/run` on Mondays at 09:00 UTC. Vercel sends the `CRON_SECRET` as a Bearer token. Change the schedule there.
- **Any other scheduler** that can send the Bearer token works the same way.

| Outcome | What happens |
| --- | --- |
| Under threshold, within limits | Paid; recipient cUSDC increases |
| Over threshold | Pending until the owner approves in Activity |
| Not an agent, paused, or bad recipient | Skipped, with the reason in the response |
| Agent out of gas | That line fails with a clear gas message |

---

## Deploying the contracts from the owner panel

Both contracts can be deployed with your connected wallet, so a new version never needs a private key or a terminal.

- **Payroll contract.** Owner panel, then **Deploy a payroll contract**. You choose the admin wallet (it defaults to the connected one) and the fee-change delay (none, 1, 2 or 7 days), review the summary, then confirm in your wallet. The app checks the new contract's admin and token before showing its address. Then set `NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS` to it, set `NEXT_PUBLIC_VEIL_PREVIOUS_PAYROLL_ADDRESS` to the old one so history stays visible, and redeploy the app.
- **Handing over the admin.** The admin can be changed any time, in two steps: the current admin proposes a wallet under **Payroll contract**, then that wallet signs in and presses **Accept**. Until it accepts, nothing changes, and the current admin can cancel. The admin can only change the fee (after the delay) and pause new schedules.
- **Auto-pay relay.** Owner panel, then **Auto-pay relay**, then **Deploy relay**. It has no owner at all.
- **After changing a contract.** The deploy buttons use the compiled code in `lib/veil/payroll-bytecode.ts` and `lib/veil/relay-bytecode.ts`. After any change in `contracts/src`, run `forge build` and regenerate them:

```bash
node -e "const f=require('fs'),h=(n,c)=>f.readFileSync('lib/veil/'+n,'utf8').replace(/(export const \w+_CREATION_BYTECODE = \")0x[0-9a-f]*(\")/,'\$1'+require('./contracts/out/'+c+'.sol/'+c+'.json').bytecode.object+'\$2');f.writeFileSync('lib/veil/payroll-bytecode.ts',h('payroll-bytecode.ts','VeilPayroll'));f.writeFileSync('lib/veil/relay-bytecode.ts',h('relay-bytecode.ts','VeilRelay'))"
```

Only a testnet is configured. Moving to a real-money network needs its own review and settings, which you do outside this panel.

## Environment variables

| Variable | Scope | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS` | Public | Deployed `VeilPayroll`. Empty means demo mode |
| `NEXT_PUBLIC_VEIL_RELAY_ADDRESS` | Public | Optional. The deployed `VeilRelay` contract. Turns on the optional "sign once, Auto Pay Agent pays the fee" paths for sends, Shield, Withdraw and proof sharing. Empty keeps everything as "I pay the fee". The server reads the same value (or `VEIL_RELAY_ADDRESS`) |
| `NEXT_PUBLIC_VEIL_PREVIOUS_PAYROLL_ADDRESS` | Public | Optional. An earlier `VeilPayroll` contract whose payments show read-only under **Activity → Previous contract**. Empty uses v1 when the address above is the published v2 contract. `none` hides it |
| `NEXT_PUBLIC_SITE_URL` | Public | Canonical origin for absolute social-card URLs |
| `NEXT_PUBLIC_PRIVY_APP_ID` | Public | [Privy](https://dashboard.privy.io) app ID that turns on "Continue with Google or email" (an embedded wallet). Empty hides the option |
| `SPONSOR_PRIVATE_KEY` | Server secret | Optional. A dedicated test wallet funded with test BNB. Turns on network-fee sponsorship (and **Get free gas**). Test network only. `GAS_SPONSOR_PRIVATE_KEY` still works. |
| `SPONSORSHIP_ENABLED`, `SPONSORSHIP_DAILY_TX_LIMIT`, `SPONSORSHIP_DAILY_GAS_BUDGET` | Server | Optional. Kill switch (`false`), calls per wallet per day (12), and daily test BNB budget (0.5). |
| `TRANSAK_API_KEY`, `TRANSAK_API_SECRET`, `TRANSAK_ENV`, `TRANSAK_REFERRER_DOMAIN` | Server | Optional. Turns on **Add money → Buy → Card or bank**. `TRANSAK_ENV` is `staging` (default) or `production`; the keys must match it. The referrer domain defaults to the site you are on |
| `TRANSAK_SELL`, `TRANSAK_HIDE_COUNTRIES` | Server | Optional. `TRANSAK_SELL=off` hides **Withdraw → Sell**. `TRANSAK_HIDE_COUNTRIES` is a comma-separated list of country codes where Transak is hidden |
| `DAYA_API_KEY`, `DAYA_ENV`, `DAYA_WEBHOOK_SECRET`, `DAYA_CUSTOMER_EMAIL_DOMAIN` | Server | Optional. Turns on **Withdraw → Naira bank** and **Add money → Buy → Naira transfer** (Nigeria). `DAYA_ENV` is `sandbox` (default) or `production`; with no setting the key decides. `DAYA_WEBHOOK_SECRET` is the signing secret of the webhook you add in Daya for that environment (optional, see Daya below). `DAYA_CUSTOMER_EMAIL_DOMAIN` is the domain of the placeholder email Daya asks for (default `customers.veil.app`) |
| `NEXT_PUBLIC_LOGIN_MODE` | Public | Optional. `social` shows only Google and email on the sign-in sheet. Anything else shows both |
| `SETUP_REQUIRE_SIGNIN` | Server | Optional. `true` limits the free setup top-up to Google or email sign-ins, one per account. Off by default |
| `SETUP_GAS_BUDGET` | Server | Optional. Test BNB a day for first-time setup top-ups across everyone. Default 0.1 |
| `TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Server, Public | Optional. Turns on the Cloudflare Turnstile check for the free setup and Pro-payment top-ups. Off unless both are set |
| `PLAN_GAS_BUDGET` | Server | Optional. Test BNB a day for Pro-payment fee top-ups across everyone. Default 0.05 |
| `NEXT_PUBLIC_SUPPORT_EMAIL`, `NEXT_PUBLIC_X_URL`, `NEXT_PUBLIC_TELEGRAM_URL`, `NEXT_PUBLIC_INSTAGRAM_URL` | Browser | Optional starting values for the footer links. Owners can change them any time under **Footer links** in the owner panel (no redeploy), and what they save wins. A link only shows when it is set. |
| `PLAN_PRO_ONLY_GAS` | Server | Optional. `true` makes ongoing fee top-ups a Pro extra. Off by default. The top-up for buying Pro and the first-time setup stay free either way |
| `VEIL_FEE_PERCENT` | Server | Optional. Veil's own fee on **Daya** cash outs and naira top-ups, a percent between `0.1` and `0.25`. Anything else leaves the fee off, with the reason in the owner panel. Empty or `0` means no fee |
| `TRANSAK_PARTNER_FEE_PERCENT` | Server | Optional. The Veil fee you set in the Transak dashboard (Products, Partner fee), `0.1` to `0.25`. Veil can't set it for you. This only lets the app tell people the total includes it |
| `ADMIN_ADDRESSES` | Server | Optional. Comma-separated owner wallets allowed to open `/admin`. `OWNER_ADDRESS` is also accepted |
| `GAS_DRIP_AMOUNT`, `GAS_DAILY_CAP` | Server | Optional. Size of each top-up (default 0.01) and the daily cap across everyone (default 200). |
| `NEXT_PUBLIC_NETWORK` | Public | Network name from `lib/chains.ts`. Empty means BNB Chain Testnet |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | **Secret** | Optional. Turns on encrypted contact backup and the public handle directory. Contact backup keeps names and @handles through clearing the browser and work on a new device. Use a free [Upstash Redis](https://upstash.com) database. Vercel KV's `KV_REST_API_URL` / `KV_REST_API_TOKEN` also work. Without it, contacts stay in the browser, with file export and import. The server only stores encrypted data |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | Public | [Reown](https://dashboard.reown.com) project ID that enables WalletConnect. Empty hides the option |
| `PRIVATE_KEY` | Shell only | Deployer key for `npm run deploy:bsc` |
| `AGENT_PRIVATE_KEY` | Server | Bot key that signs automated and "Sign once" payments |
| `CRON_SECRET` | Server | Bearer token for `/api/agent/run` and `/api/agent/tick` (automatic payments) |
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
| Wallets | Injected wallets (EIP-6963), WalletConnect, and optional Google or email sign-in through [Privy](https://privy.io), all loaded on demand |
| Rates | Chainlink FX feeds, Frankfurter (ECB) and CoinGecko, merged by `/api/rates` |
| Backup | Upstash Redis (or Vercel KV) holding encrypted contacts |
| Client crypto | `@zama-fhe/sdk` with the hosted testnet relayer (encrypt, decrypt, shield, unshield) |
| Agent | Next.js API routes, server-side Zama encryption, `AGENT_PRIVATE_KEY` |

---

## Project structure

```
contracts/src/           VeilPayroll.sol, VeilRelay.sol (sign-once relay)
contracts/test/          Foundry tests and a confidential token test double
contracts/script/        Deploy scripts (BNB Chain Testnet). The owner panel can also deploy both
app/                     Routes: dashboard, payouts, runs, policies, payees, activity, received, insights, help, settings, onboarding
app/api/agent/           run (scheduled), pay (signed one-time run), relay and finalize (sign-once), share, mint, status
app/api/rpc/sepolia/     Read-only pass-through for Zama's key check, with fallback endpoints
app/api/book/            Encrypted contacts backup (login and read/write)
app/api/handles/         Public handle directory (claim, release, look up)
app/api/rates/           Display-currency rates (Chainlink, ECB, CoinGecko)
components/live/         Contract-backed UI: dashboard, policies, activity, spend chart
components/payouts/      Pay, multi-person pay, CSV import, fund and agent cards
components/runs/         Pay-run editor and executor
components/agent/        The Auto Pay Agent page
components/admin/        Owner panel, including contract deploy and admin hand-over
components/payees/       Address book and contacts backup card
components/settings/     Settings building blocks (grouped sections, switches)
components/landing/      Landing page sections
components/ui/           Shared UI, including the receipt card
lib/veil/                ABI, config, reads and writes, Zama helpers, agent runner and auth
lib/wallet.ts            Wallet discovery, WalletConnect, reconnect
lib/server/              Server-only helpers (backup storage)
public/                  Icons, service worker and photos (public/people)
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
- **Local data.** Payees, your display name and saved pay runs live in your browser. They can be backed up, encrypted, to a storage database you provide.
- **Privacy limits.** Veil hides amounts, not who paid whom or when. A wallet from Google or email sign-in is tied to that account by Privy.
- **Zama delays.** Newly created encrypted values can take a while to become readable on the test network, so a new balance or payment can show "Updating" for a few minutes. Withdraw waits and retries.
- **Notifications** only arrive while the app is open or in the background.
- **Demo mode** is labelled and never touches the chain.

---

## Roadmap

**Done**

- [x] Encrypted policies, limits, and approvals in a smart contract
- [x] Confidential cUSDC payouts from the owner's wallet
- [x] Shield and unshield via Zama confidential wrappers
- [x] Agent role with no read access, pause switch, selective disclosure
- [x] Multi-person payouts (with or without a spending rule), CSV import, saved pay runs, payees and `@handles`
- [x] Onchain automatic schedules, run by the Auto Pay Agent
- [x] One-signature runs and scheduled agent pay runs (owner approves over-threshold)
- [x] Expiring Share proof, with a live countdown, expiring-soon alerts, and extend or end access
- [x] Sign once, Auto Pay Agent pays the fee: a small ownerless relay contract for sends, Shield, Withdraw and proof sharing
- [x] A dedicated Auto Pay Agent page with setup, status and a pause switch
- [x] Encrypted backup of contacts **and saved pay runs**, so a new device picks up where you left off
- [x] Optional contract fee support, with fee-aware screens and an admin hand-over in two steps
- [x] Owner panel with kill switches, plus wallet-based deploy of the payroll and relay contracts (no private key)
- [x] Optional bank and card on and off ramps (naira via Daya, card and bank via Transak)
- [x] Google and email sign-in (optional)
- [x] Wallet picker with WalletConnect, responsive app, bank-style receipts, statements, notifications, Home Screen install
- [x] Video demo and product screenshots

**Next**

- [ ] Earn: a "Save & earn" shell is in the app (coming soon, no rates, no deposits). Real confidential yield vaults come once Zama vaults exist on BNB Chain
- [ ] Team approvals: a second person must approve payments above a limit (needs a contract update)
- [ ] Security alerts by email, and push notifications when the app is closed
- [ ] Stealth addresses to hide recipients
- [ ] Independent security audit
- [ ] Mainnet and additional networks

---

## Optional: bank and card ramps

Both are off until you add their keys, and none of it touches the payroll contract.

- **Naira (Daya).** **Withdraw → Naira bank** cashes out USDC to a Nigerian bank account. **Add money → Buy → Naira transfer** tops up by bank transfer when Daya can send USDC on the network. Needs `DAYA_API_KEY`; add `DAYA_WEBHOOK_SECRET` for instant status. Test mode is a rehearsal (Daya's test environment is Ethereum only, so no token moves).
- **Card and bank (Transak).** **Add money → Buy** and **Withdraw → Sell** open Transak inside the app. Needs `TRANSAK_API_KEY` and `TRANSAK_API_SECRET`; Transak's test environment cannot sell USDC on BNB Smart Chain, so selling is a screens-only walkthrough there. In production Transak only accepts these calls from server IPs you register with them (on Vercel, static IPs).
- **Veil's own fee.** An optional 0.1 to 0.25 percent: `VEIL_FEE_PERCENT` for Daya, and `TRANSAK_PARTNER_FEE_PERCENT` mirroring what you set in Transak's dashboard. Both are off by default.
- **Safety.** Every provider call goes through the app's own server routes. Keys never reach the browser, and the owner panel shows each provider's last problem (never a key).

---

## Links

- **Live app:** [https://use-veil-privacy.vercel.app](https://use-veil-privacy.vercel.app)
- **Repo:** [github.com/mayor690/Veil](https://github.com/mayor690/Veil)
- **Hackathon:** [BNB Privacy Hackathon](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon)
- **Zama docs:** [docs.zama.org/protocol](https://docs.zama.org/protocol)
- **Photos:** sample photos on the marketing page. They illustrate sample scenarios and are not Veil customers.
