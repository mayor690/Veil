# Veil: what the BNB privacy paper and Zama confidential vaults mean for us

Written 24 Dec 2026. Sources: BNB Chain's privacy whitepaper post (14 Dec), Zama's BNB Chain announcement (15 Dec), Zama's Zerion posts (Sep, Oct, 24 Dec), and Zama's Confidential Vault docs. The X post you linked could not be opened from here, so this uses Zama's own published posts about the same launch. If the tweet says something different, paste its text and I will adjust.

## 1. BNB Chain privacy whitepaper: "Public Settlement, Private Books"

**What it says**
- Principle: verify what matters, reveal only what is necessary. BNB Chain calls this Selective Visibility.
- Five places information leaks: identity, balances, credentials/data, who paid whom, and trading intent.
- On BNB Smart Chain today, builders combine tools: Fluidkey (fresh receiving addresses), Privacy Pools and Hinkal (shielded balances), Primus, zkPass and Brevis (prove facts without revealing data). Zama is named for encrypted computation (FHE).
- The "New L1" has native private notes and scoped, read-only viewing for an accountant. The paper says this is a design direction, with implementation and security review still ahead.
- Its first roadmap items are confidential stablecoin and treasury flows. Zama mainnet on BNB is planned for Q1 2027; BSC testnet is live now.

**Where Veil already fits**
- Payroll and treasury with private amounts is exactly the first use case BNB Chain names.
- "Share proof" is the paper's scoped viewing for an accountant: the other person can read one record, and cannot spend.

**What we can do with it**
| Idea | What it adds | Depends on | Size |
| --- | --- | --- | --- |
| Expiring or revocable Share proof | Matches "user-authorized, scoped disclosure". Today a share cannot be undone | Whether the Zama protocol can expire or revoke a read grant. Zama says access can expire or be revoked, but our current contract grants permanently, so this needs a contract change and a redeploy | M |
| Fresh receiving address per payee (Fluidkey style) | Hides which payments go to the same person. Today recipient addresses are public and reusable | Stealth-address support and a payee flow change | L |
| "Prove a payment happened" attestations | A receipt a landlord, embassy or bank can check without seeing your history | zkPass/Primus style tooling, or a Veil-signed receipt | M |
| Plain "what is public" panel | Honest copy: amounts private, addresses, times and token public | Copy only | S |
| Positioning | "Confidential payroll and treasury on BNB Chain" | Copy only | S |

Keep our claims inside what Zama actually does: balances and amounts are encrypted; addresses, token and timing are public. Do not claim the New L1 features, quantum safety, or anonymity.

## 2. Zerion and Zama confidential vaults

**What was announced**
- Zerion supports Zama confidential tokens (ERC-7984) in its wallet, shown beside public holdings. You reveal a balance with a signed, time-limited permit. Since 24 Dec you can also deposit into Zama confidential vaults from inside Zerion, on Ethereum.
- How a confidential vault works: everyone's encrypted deposits are pooled into a daily batch. Only the total is decrypted and sent to a normal public yield vault (for example Morpho/Steakhouse). Encrypted vault shares come back to each person at the same rate. Observers see who joined and the batch total, not each person's amount. Users can always leave on their own with quit or claim.
- 16 vaults, 5 curators, 5 assets (USDC, USDT, AUSD, WBTC, tGBP) are live on Ethereum. Zama's docs list mainnet and Sepolia addresses.

**What is not confirmed**
- I found no confidential vault contracts or curators on BNB Chain yet. Zama's BNB post lists wallets, payments, lending and vaults as things partners can build, with mainnet in Q1 2027. Before any build we need to check Zama's registry and docs for BSC testnet vault and batcher addresses.

**Why it matters for Veil**
Idle payroll money could earn yield while staying private. The vault's private ERC-7984 balance is the same kind of balance Veil already holds, so no new custody model is needed.

**Suggested scope (each phase ships on its own)**
1. **Read-only "Earn" page.** List the vaults available on the connected network, their public yield, and your own position (decrypted with your permit). If none exist on BSC testnet, show a calm "coming to BNB Chain" state. Size S.
2. **Deposit and redeem.** Use Zama's batcher ABI and SDK: join today's batch, show batch status and when it settles, and let you leave early. Show shares in Home as a second private balance. Size M.
3. **Treasury buffer.** Because batches settle daily, money in a vault is not instantly spendable. Use our existing Auto-pay "due" data and runway widget to keep enough liquid for the next schedules, and offer "move idle money to Earn" and "bring back what auto-pay needs". Size M.
4. **Rules and proof.** A spending rule for how much may sit in vaults, and Share proof for an accountant to see a vault position. Size M.

No change to the VeilPayroll contract is needed for phases 1 to 3. Vault shares are a different token, so payments must be funded from the plain cUSDC balance first. That makes redeem-before-pay an app-side step.

**Risks to be clear about**
- Daily batching means no instant withdrawal.
- Vault smart-contract and curator risk is real money risk on mainnet. Testnet yields are not real.
- The batch total and participation are public.
- We must first fix the private-balance reveal delays. A vault position that cannot be read is worse than no vault.

## 3. Incoming and other notifications (for when we plan it)

**"You received a payment"**
- Detect it: watch confidential transfers sent to your address. The public BNB testnet RPC refuses log queries, so this needs a log-capable RPC or an indexer (Zama points to Goldsky for this), or a small watcher on our server.
- In app: show "New private payment from @name", then decrypt the amount after you open it.
- Phone push (app closed): needs a push service with subscriptions stored on a server. The push text must stay generic ("You have a new private payment"), because the push provider would otherwise see the amount. Today notifications only work while Veil is open.

**Other notifications worth having**
| Notification | Channel | Needs |
| --- | --- | --- |
| Payment sent, failed, or waiting for your OK | In app, push | Exists in part |
| Auto-pay due, auto-pay finished | In app, push | Exists in part (due) |
| Your balance is ready again (when the privacy network catches up) | In app | Small |
| Low balance before a scheduled run | In app, push | Small, uses runway data |
| Sending permission about to expire | In app | Small |
| Someone shared proof with you | In app, push | Watch share events |
| New sign-in on a new device | Email/in app | Needs Privy events or a server |
| Weekly summary | Email/push | Server |

Decision needed from you: do you want real push (needs a small server and database) or in-app only for now.

## Suggested order
1. Wait for the Zama private-balance fix; keep quick send limited until it is stable.
2. Copy pass: "what is public" panel and the BNB positioning (S).
3. Notifications: "balance ready", "permission expiring", and incoming payment (in app) once we have a log source (S to M).
4. Earn page, read-only, once BSC vault addresses are confirmed (S).
5. Expiring Share proof (needs a contract change) and vault deposit/redeem (M).
