# Contract changes to plan before mainnet

A running list of every change to the Veil contracts that came up while building the app. None of it is built.
The deployed `VeilPayroll` on BNB testnet stays as it is. The app works around each item today, and the workaround is
noted so the cost of waiting is clear.

Last updated 28 Dec 2026 (added: Auto Pay Agent can share proofs).

## Status (28 Dec 2026)

Built as `VeilPayroll` v2 and deployed to BNB Testnet at `0x94B9548861De13e4781101Eb89Ec08015478b0b4` (fee 0%, fee delay 0). Source: `contracts/src/VeilPayroll.sol`, design: `contracts/VeilPayroll-design.md`. The app detects v2 by itself. Set `NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS` to the v2 address and it shows automatic payments, one-confirmation payments to several people, and shares that expire. Also wired: old-contract history under Activity (read-only), an expiry choice on the single-payment share, the contract fee shown on payments under a spending rule, a pause check for new automatic payments, a warning for schedule lines that will be skipped, share expiry on the owner side, and a contract section in the owner panel for the admin wallet.

## Read this first

- **A change is a new deployment.** `VeilPayroll` is not upgradeable. A new version means a new address, new policies,
  and a new payment history. Old payments stay readable only at the old address. Before the first mainnet launch is the
  cheapest time to batch every change below into one version.
- **Zama's encrypted permissions are permanent.** Once a payment's amount has been shared with a wallet, that wallet can
  read it forever. This shapes the expiry item below.
- **No mainnet exists yet.** Zama on BNB mainnet is planned for Q1 2027. There is no mainnet address in the app.

## 1. Share many payments in one confirmation

**Today:** `grantPaymentAudit(paymentId, auditor)` shares one payment. The new "Share proof" on a spending rule asks for
one confirmation per payment (up to 40). Wallet apps prompt every time. It works, but it is slow for a large rule.

**Change:**

```solidity
function grantPaymentAuditBatch(uint256[] calldata paymentIds, address auditor) external;
```

Loops the existing checks (caller owns the payment, auditor is not zero), allows the amounts and held amounts, and emits
one `AuditGranted` per payment so the existing index keeps working. Cap the array (for example 100) to stay inside the
gas limit.

**App change:** `grantPaymentAudits` calls it once. The batch link and receipt stay as they are.

**Optional later:** a version that takes a spending-rule number and a range of payment numbers.

**Let the Auto Pay Agent share proofs too (raised 28 Dec).** `grantPaymentAudit` and `grantPolicyAudit` only accept the
payment's owner, so the Auto Pay Agent cannot grant a proof for you, and the one-signature path that sends payments
cannot be reused for sharing. The change is small: let an approved agent call the grant functions on the owner's behalf,
the same way `pay` already accepts `isAgent[owner][msg.sender]`. The owner would sign one message, as with a payment run,
and the server wallet would grant every payment. Do this together with the batch function above, and keep the agent
limited to granting for the owner who approved it.

**Today's workaround:** the app now sends all the grants back to back and confirms them together, so a large rule takes
seconds, not minutes. Google and email sign-ins never see a prompt. A wallet app still asks once per payment.

## 2. Expiry for shared proofs

**Today:** a share is permanent and cannot be undone. The sheet says so. The app has no expiry.

**What is and isn't possible:**

- A number someone has already decrypted cannot be taken back. Nothing on-chain changes that.
- Zama's permission list has no timer. The contract cannot make an existing permission lapse.

**Options to design, in order of how real they are:**

1. **Share a copy, not the original.** Make a new encrypted value for each share (the value plus zero), allow the
   auditor on the copy only, and store `{copyHandle, expiresAt}` per share. The app and the proof index stop offering
   the link after `expiresAt`, and later shares of the same payment get a fresh copy. This limits what a leaked link can
   reach and gives expiry in the app. It is not a cryptographic expiry for someone who already decrypted.
2. **Ask Zama for a time-limited or revocable permission** in a newer version of their library, and use it if it exists.
3. **Per-share counters:** a limit on how many times a share can be opened is not enforceable on-chain, so skip it.

**Decide before building:** is "the link stops working after N days" enough, or is real revocation required? The honest
answer to users today is that revocation is not possible.

## 3. Fees

**What was raised:** a fee hook that is zero today, and "fee editing later" in the owner panel.

**On-chain fee on spending-rule payments** (only these go through `VeilPayroll`):

- State: `feeBps` (capped, for example 100 = 1%), `feeRecipient`.
- In `pay`, take the fee from the amount under encryption and send it to `feeRecipient`. Use a wider number type for the
  multiplication so a large amount cannot overflow.
- Events: `FeeCharged(owner, paymentId)` (no amount, to keep it private).
- Who can change it: a multisig with a timelock, and a hard cap in code.

**Quick sends do not touch `VeilPayroll`.** They call the token directly, so no contract change here can charge on them.
A fee on quick sends would need a small forwarding contract that takes the fee and forwards the rest. Decide whether that
is wanted.

**No contract change needed for these:**

- Cash out margin: Daya's developer fee (0 to 50% of each deposit) is set per funding account in the server code, so no contract change is needed.
- Buying USDC: Transak's partner fee is set in its dashboard.
- Sponsored network fees: the fee hook in the app (`lib/server/fee.ts`) can charge or stay at zero.

## 4. Network fees on mainnet

**Today:** on testnet the app tops up wallets with free gas, and a relayer wallet covers sponsored calls. That is testnet
only. There is no sponsorship on mainnet.

**Options:**

- An ERC-4337 paymaster on BNB Chain. Smart-wallet users only.
- A signed-call entry point on the contract (EIP-712 with a nonce and deadline), so a relayer can submit a user's `pay`,
  `grantPaymentAudit` and similar calls. It must accept ERC-1271 signatures so smart wallets work. This is a contract
  change, and it needs a careful review for replay and front-running.

## 5. Pay several people in one transaction

**Raised by me while reading the contract; not asked for yet.** `pay` takes one recipient and one encrypted amount, so
Auto-pay and "Several people" send one transaction per person.

**Change:** `payBatch(owner, policyId, recipients[], externalEuint64[] amounts, bytes inputProof)` that runs the same
checks and limit logic per recipient and returns the payment numbers. The inputs can share one proof. Cap the array
size.

## 6. Scheduled one-off sends

**Today:** not built. Auto-pay schedules run from the app or from the optional Auto Pay Agent. Nothing runs by itself on
a date.

**Option:** store an encrypted amount, a recipient and a due time, and let an approved agent (the existing `setAgent`
pattern) call `execute(id)` once the time has passed. A contract cannot run on its own, so a keeper is still needed.
Worth doing only if the app side (schedule screen and keeper) is also built.

## 7. Items decided not to change

- **@usernames stay off-chain.** The directory holds handle, wallet, time and a signature. No handle text goes on-chain.
- **Cash out and buying USDC** use partners, so there is no contract work.
- **Save and earn** waits for a confidential vault on BNB Chain. That is Zama's side. Veil's contract does not change
  for it.

## 8. Before mainnet (my additions)

These are not contract features, but they gate launch.

- A professional audit of the final contract, plus tests for every item above.
- The owner of any fee or pause setting should be a multisig, with a timelock on fee changes.
- Verify the source on BscScan.
- Decide how users move from the testnet contract to the mainnet one. There is no data to migrate, but the app should
  read the right address per network. Today it reads one address from `NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS`.
- Re-check the Daya and Transak accounts in live mode, and the BNB mainnet USDC address.
- Give the mainnet warning once more before any mainnet configuration is added.

## Suggested order

1. Batch share (1), batch pay (5): small, clear, and they remove the most confirmations.
2. Fees (3): needs a decision on quick sends first.
3. Expiry (2): needs a design decision and a check with Zama.
4. Mainnet network fees (4) and scheduled sends (6): only if wanted at launch.


## VeilRelay v2 and VeilFeeVault (platform fee on quick sends)

- **Why:** quick sends went straight to the token, so no contract could take a fee. They now go through a relay that does.
- **VeilRelay (v2, `contracts/src/VeilRelay.sol`):** `send` adds a signed `maxFeeBps`; new `sendDirect` for My wallet (one confirmation); fee taken from what the token actually moved; EIP-712 domain version 2. Version 1 is kept at `contracts/src/legacy/VeilRelayV1.sol`.
- **VeilFeeVault (`contracts/src/VeilFeeVault.sol`):** holds the rate (at most 1%, raises after a delay, lowering instant), the fee wallet, and releases only totals that mix at least `minSweepSends` sends.
- **Deploy (owner panel):** vault, then relay (with the vault address), then "Connect". Set `NEXT_PUBLIC_VEIL_RELAY_ADDRESS`, `NEXT_PUBLIC_VEIL_FEE_VAULT_ADDRESS`, `NEXT_PUBLIC_VEIL_RELAY_VERSION=2`, redeploy the app.
- **Regenerate the panel's deploy code after any contract change:** run `forge build`, then copy `bytecode.object` from `contracts/out/VeilRelay.sol/VeilRelay.json` into `lib/veil/relay-bytecode.ts` and from `contracts/out/VeilFeeVault.sol/VeilFeeVault.json` into `lib/veil/vault-bytecode.ts`, keeping the constructor ABI exports in step.
- **Testnet checks before turning the fee on:** a send at 0%, then at a small rate; confirm the recipient gets the typed amount, the vault receives the fee, release works after the set number of sends, and that 3 people per transaction fits the live token's limits.
- **Users:** each person allows the new relay once (operator permission, 90 days) on their first send.
