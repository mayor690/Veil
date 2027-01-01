# VeilRelay v2 and VeilFeeVault: a platform fee on quick sends

Status: Built and reviewed (3 review rounds, Slither, 445 tests passing). Not deployed. Target: BNB Smart Chain Testnet (chain 97). Language: Solidity 0.8.24, Foundry, OpenZeppelin 5.x, Zama FHEVM library. Companions: `VeilRelay` v1 (live, unchanged, see `VeilRelay-design.md`) and `VeilPayroll` v2 (live, unchanged).

Review tracker
- [ ] Design (you, this doc)
- [ ] Security (thorough review, Slither)
- [ ] Tests (unit, fuzz, invariants)
- [ ] Testnet check after deploy (see section 20)

## Action items (living)

Empty. Filled after each review round.

## Changes made during review (these override the sections below where they differ)

1. **Vault releases totals only.** A security review found that a fee wallet could sweep right after one send and read that one fee. The vault now has `MIN_SWEEP_SENDS` (constructor argument, at least 1). `sweep()` reverts with `NotEnoughSends` until that many sends have been counted, then resets the counter. Constructor is `(token, admin, feeDelay, minSweepSends)`.
2. **Relay binding.** `bindRelay(relay)` is owner-only and one-time. It checks the relay's `TOKEN()` and `VAULT()` match. The relay calls `recordSend()` on the vault once per fee-bearing send transaction, and the vault only accepts it from the bound relay. Fee-bearing sends revert until the relay is bound (so the fee cannot be turned on before binding).
3. **Counting.** A send is counted at most once per block, so one transaction (or one smart wallet batching calls) cannot stand in for many sends.
4. **Vault token check.** The relay constructor rejects a vault whose `TOKEN()` differs from its own.
5. **Residual risks, accepted.** Someone who controls every other counted send, or one sender making many separate sends, can still narrow a released total down. The sweep count makes this costly, not impossible. On mainnet use a high `minSweepSends` (for example 20) and a fee delay of a day or more.
6. **Fee errors.** The relay reverts with `FeeCapExceeded(feeBps, maxFeeBps)` when the rate is above the signed cap.
7. **App rollout switch.** `NEXT_PUBLIC_VEIL_RELAY_VERSION=2` (with `NEXT_PUBLIC_VEIL_FEE_VAULT_ADDRESS`) turns the app onto the new relay. Unset, the app keeps using a version 1 relay unchanged.
8. **Batch size.** With the fee on, the app sends 3 people per transaction (each person costs several private operations). At 0% it sends up to 10, as before. The real limit on the live token is checked on testnet before raising it.
9. **What the sender can read.** With the fee on, the token moves your amount to the relay first, and you can read that transfer. The recipient gets `gross - fee` from the relay. Recipients and the "who sent it" display resolve the real sender from the relay's `Sent` event.

## 1. Why this exists

Quick sends (one person or several, no spending rule) go from your wallet straight to the token today. No Veil contract is involved, so no fee can be taken. A fee can only be enforced by a contract that sits in the path. This change puts one in the path for every quick send, whether the Auto Pay Agent submits it (sign once) or you submit it (My wallet), for Pro and Free alike.

Two contracts:
- `VeilRelayV2`: the v1 relay plus a fee on `send`, and a new `sendDirect` so My wallet needs one confirmation.
- `VeilFeeVault`: holds the fee rate (changeable after a delay, as `VeilPayroll` does) and collects fees without being able to read any single fee.

## 2. Goals and non-goals

Goals
- G1 Charge a platform fee (0 to 1%) on every send made through Veil, for everyone.
- G2 The fee wallet can only ever learn the running total of fees, never the amount of any one send.
- G3 The fee rate can change, but an increase is announced first (delay) and a signed request carries a cap, so no one pays more than they agreed to.
- G4 Keep v1's promises: no owner on the relay, no funds at rest, anyone can relay, shield and unshield unchanged.
- G5 One confirmation for My wallet sends; one signature for sign-once sends.

Non-goals
- No fee on shield, unshield, or payroll payments (payroll already has its own fee).
- No Pro discount or exemption onchain in this version (see 19).
- No pause or upgrade on the relay.
- Cannot stop someone sending privately from another wallet app without using Veil. The fee covers sends made through Veil.

## 3. Requirements

Functional
- F1 `send` (signed) and `sendDirect` (owner calls) move 1 to 10 encrypted amounts to the signed recipients, taking the fee out of each amount.
- F2 Fee per recipient = `floor(gross / (10000 + bps)) * bps`. The recipient receives `gross - fee`. With `bps = 0` the fee path is skipped.
- F3 The app shows the sender "you send X, fee Y" by choosing `gross = X + X*bps/10000`, so the recipient gets about X.
- F4 `VeilFeeVault.sweep()` sends the vault's whole balance to the fee recipient. Anyone may call it.
- F5 The vault admin proposes a new rate and recipient; it applies after `FEE_DELAY`. Lowering the rate with the same recipient applies at once.

Security (each is a test)
- S1 No value moves without the owner's signature, or the owner calling `sendDirect` themselves.
- S2 The fee is computed by the contract from what the token actually moved. A client cannot send a fee of zero.
- S3 For each recipient, `recipient_received + fee = owner_debited`, exactly. The relay holds zero cUSDC after every call.
- S4 A request fails if the current rate is above its signed `maxFeeBps`.
- S5 Rate is never above 100 bps (1%), at any time, from any caller.
- S6 The vault exposes no function that reveals or transfers a single fee. `sweep` moves the whole balance only.
- S7 The admin cannot touch user funds, sends, or balances. It can only change the rate and recipient (with delay) and cancel a pending change.
- S8 If the owner's balance is too low, the send moves zero and so does the fee, without reverting (same as v1 and the token).

## 4. Terminology and actors

- gross: the encrypted amount the owner signs for one recipient. The token pulls it from the owner.
- fee: the platform's share of gross. net: gross minus fee, what the recipient gets.
- Vault: the contract that receives fees. Fee recipient: the wallet the vault sweeps to.

| Actor | On/off chain | Trust | Can do |
| --- | --- | --- | --- |
| Owner (sender) | Onchain | Trusted for own funds | Signs `send`, calls `sendDirect`, cancels a nonce, revokes operator permission |
| Relayer / Auto Pay Agent | Onchain | Untrusted | Submit a valid signed request and pay gas |
| Vault admin (you) | Onchain | Semi-trusted | Propose, apply, cancel fee changes; transfer admin (two steps) |
| Fee recipient | Onchain | Semi-trusted | Receives the swept total, can read only that total |
| Anyone | Onchain | Untrusted | Relay a signed request; call `sweep` |
| Token admin | Onchain | Trusted dependency | Token-level controls, outside this design |

## 5. Language and runtime

Solidity 0.8.24 (checked arithmetic), `evm_version = cancun`, Foundry. New dependency for the relay: the Zama FHEVM library and `ZamaBscConfig` (already used by `VeilPayroll`), because the relay now does arithmetic on encrypted values. Base contracts: v1 `VeilRelay` (kept: EIP-712, ERC-1271, nonces, shield, unshield), `VeilPayroll`'s `_settleWithFee` pattern (reused for the fee math), OpenZeppelin `Ownable2Step` for the vault.

## 6. Transaction and execution model

Every function is atomic. Order: validate public inputs, deadline, nonce, signature (or `msg.sender == owner`), fee cap, then external calls (checks, effects, interactions). Both `send` paths are `nonReentrant`. The vault's `sweep` is `nonReentrant`.

Encrypted-input binding is unchanged from v1: the owner encrypts for `(token, relay)`, so the token accepts the handle when the relay is the caller. The relay never calls `FHE.fromExternal` itself, so the proof is not tied to whoever submits, and "anyone can relay" still holds. The relay gets an encrypted amount to work on from the token's return value.

## 7. Standards and interfaces

- ERC-7984 confidential token, as deployed: `confidentialTransferFrom(from, to, bytes32 handle, bytes proof)` returns the amount actually moved; `confidentialTransferFrom(from, to, euint64)` and `confidentialTransfer(to, euint64)` for values the caller already holds; `confidentialBalanceOf`; `isOperator`.
- EIP-712 typed data (domain `VeilRelay`, version `2`) and ERC-1271 for smart wallets.

## 8. Architecture and flow of funds

```mermaid
sequenceDiagram
  participant O as Owner
  participant S as Submitter (Agent or owner)
  participant R as VeilRelayV2
  participant V as VeilFeeVault
  participant T as cUSDC token
  O->>O: encrypt gross amounts for (token, relay), sign (or just submit)
  S->>R: send / sendDirect
  R->>V: feeBps()
  R->>R: deadline, nonce, signature, feeBps <= maxFeeBps
  loop each recipient i
    R->>T: confidentialTransferFrom(owner, relay, gross_i) returns pulled_i
    R->>R: fee_i = floor(pulled_i / (10000+bps)) * bps
    R->>T: confidentialTransfer(recipient_i, pulled_i - fee_i)
  end
  R->>T: confidentialTransfer(vault, sum(fee_i))
  Note over V,T: later: anyone calls V.sweep() -> whole balance to fee recipient
```

| Step | Who moves what | Invariant |
| --- | --- | --- |
| Pull | Token moves gross_i from owner to the relay | Moves zero if the owner's balance is short |
| Pay | Relay moves pulled_i minus fee_i to the recipient | Recipient only the signed address |
| Fee | Relay moves the sum of fees to the vault | Sum of outputs equals sum of pulls |
| Sweep | Vault moves its whole balance to the fee recipient | Vault holds only unswept fees |

Resting-state invariant: the relay holds no cUSDC between transactions. The vault holds only fees not yet swept. Neither has any function that sends an arbitrary amount.

Dependencies: the token (fixed), the vault (fixed in the relay's constructor), the Zama input verifier and ACL (called by the token). Assumption to prove in tests and on testnet: the token gives the relay permission to use the amount it returns (the same behavior `VeilPayroll` relies on).

## 9. Contract design

### VeilRelayV2

Immutables: `TOKEN`, `UNDERLYING` (as v1), `VAULT` (address). Constants: `MAX_BATCH = 10`, `MAX_TTL = 1 hours`.

Storage: `usedNonce[owner][nonce]` (as v1). Nothing else. No owner, no pause, no upgrade.

| Function | Caller | Does | Events | Reverts |
| --- | --- | --- | --- | --- |
| `send(owner, recipients, amounts, inputProof, maxFeeBps, nonce, deadline, sig)` | Anyone | Verifies the signature, then runs the fee path | `Sent(owner, nonce, count, feeBps)` | deadline, nonce used, bad signature, batch size, bad recipient, `feeBps > maxFeeBps` |
| `sendDirect(recipients, amounts, inputProof, maxFeeBps)` | The owner only (`msg.sender` is the owner) | Same, no signature or nonce | `Sent(owner, 0, count, feeBps)` | batch size, bad recipient, `feeBps > maxFeeBps` |
| `shield`, `unshield`, `cancel` | As v1 | Unchanged | As v1 | As v1 |

Fee path (pseudocode):
```
bps = VAULT.feeBps()
require(bps <= maxFeeBps)
if bps == 0: forward each (handle, proof) to the token for each recipient   // exactly v1
else:
  total = 0
  for i in recipients:
    pulled = token.confidentialTransferFrom(owner, this, handle_i, proof)   // euint64
    fee_i  = div(pulled, 10000 + bps) * bps
    allowTransient(pulled - fee_i, token)
    token.confidentialTransfer(recipient_i, pulled - fee_i)
    total  = total + fee_i
  allowTransient(total, token)
  token.confidentialTransfer(VAULT, total)
```
`fee_i <= pulled_i * bps / (10000 + bps) < pulled_i`, so the subtraction never underflows. Division comes first so nothing overflows at the largest 64-bit value (the same reason `VeilPayroll` divides first). Sends under 0.01 USDC pay a fee of zero.

Typed data (version 2): `Send(address owner,address[] recipients,bytes32[] amounts,bytes inputProof,uint16 maxFeeBps,uint256 nonce,uint256 deadline)`. `Shield` and `Unshield` keep their v1 fields.

### VeilFeeVault

Immutables: `TOKEN`, `FEE_DELAY` (at most 7 days). Roles: owner (admin, `Ownable2Step`, `renounceOwnership` disabled).

Storage: `feeBps` (uint16, at most 100), `feeRecipient` (address), `pendingFee {bps, to, effectiveAt}`, `proposed` (bool).

| Function | Caller | Does | Events | Reverts |
| --- | --- | --- | --- | --- |
| `proposeFee(bps, to)` | Owner | If `to == feeRecipient` and `bps <= feeBps`, applies now. Otherwise stores it with `effectiveAt = now + FEE_DELAY` | `FeeProposed` or `FeeApplied` | `bps > 100`, `to` zero or the vault, a non-zero rate with no recipient |
| `applyFee()` | Owner | Applies the pending change once its time has come | `FeeApplied` | nothing pending, too early |
| `cancelFee()` | Owner | Drops the pending change | `FeeCancelled` | nothing pending |
| `sweep()` | Anyone | Sends the vault's whole balance to `feeRecipient` | `Swept(recipient)` | no recipient set |
| `feeBps()`, `feeRecipient()`, `pendingFee()` | Anyone | Read | | |

The vault never calls anything that reveals an amount, and has no function for a partial or per-send transfer. The token lets the fee recipient decrypt only the handle it receives from `sweep`, which is the sum since the last sweep.

## 10. Deployment and initialization

1. Deploy `VeilFeeVault(token, admin, feeDelay)`. Starts at 0% with no recipient. Admin: your wallet (two-step handover available).
2. Deploy `VeilRelayV2(token, vault)`.
3. From the owner panel: propose the first rate and recipient; apply after the delay.
4. Set `NEXT_PUBLIC_VEIL_RELAY_ADDRESS` to the new relay (and the vault address for fee display). Redeploy the app.

Both deploy from the owner panel with your connected wallet: the panel gets two new forms and compiled deploy code for each contract.

## 11. Upgradeability and migration

Neither contract is upgradeable. A change means new addresses.
- Relay: stateless, so switching is cheap. Each user allows the new relay once (operator permission and, for adding money, a USDC allowance). The old relay keeps working and is harmless until switched off in the app.
- Vault: if it ever needs replacing, deploy a new vault and a new relay that points at it. The old vault's fees stay sweepable.

## 12. Key management and signing

EIP-712 domain `VeilRelay` v2, this chain and address, with a nonce, a deadline of at most one hour and now `maxFeeBps` in every send. ERC-1271 for smart wallets. The admin key should be a wallet you protect well (a hardware wallet or multisig on mainnet). Its worst case is raising the fee to 1% after the delay.

## 13. Security considerations

| Vulnerability | Applicable? | Mitigation |
| --- | --- | --- |
| Reentrancy | Yes, token calls | `nonReentrant`; fee math before the token calls it feeds; the token and vault are fixed |
| Access control | Yes | Relay has no roles; vault owner only changes rate, recipient, cancel; `sendDirect` requires `msg.sender == owner` |
| Overflow | Checked | Divide before multiply; fee below gross by construction; rate at most 100 |
| Unchecked external call | Yes | All token calls are to the fixed token; any revert reverts the whole call |
| Fee-on-transfer / rebasing | No | The token is a fixed confidential wrapper |
| Signature replay | Yes | Nonce, deadline, domain, chain, and `maxFeeBps` in the signed data |
| Front-running a fee change | Yes | Increases wait `FEE_DELAY`; `maxFeeBps` cap in every request |
| Value stuck in the relay | Yes | Outputs equal inputs by construction; invariant test that the relay balance is zero |
| Denial of service | Yes | Batch at most 10; app sends 5 per transaction when the fee is on (FHE gas) |
| Approval persistence | Yes | Operator permission is time-limited by the owner; one-time per contract |
| Privacy leak to the fee wallet | Yes | Fees go to a vault with no per-fee readout; only the swept total is readable |
| Centralization | Yes | Admin limited to a 1% cap with delay; documented in 15 |
| Timestamp dependence | Minor | Only for deadlines and fee delay, with tolerance of seconds |

## 14. Trust model and threat analysis

| Key | Worst case if compromised | Mitigation | Detection |
| --- | --- | --- | --- |
| Vault admin | Raise the fee to 1% for new sends after the delay; point fees at its own wallet | Delay, 1% cap, `maxFeeBps` in signatures, two-step admin transfer, `cancelFee` by the owner | `FeeProposed` event alerts |
| Fee recipient | Reads the swept total only | Aggregated; nothing per send | n/a |
| Auto Pay Agent | Delay or skip a request; cannot change it | Signature covers every field | Failed relays in logs |
| Owner key | Their own funds only | Standard wallet safety | n/a |

## 15. Emergency response

No pause, by design. If the fee must stop, the admin lowers the rate to 0, which applies at once. If the relay is unsafe, users revoke operator permission on the token and the app points back at the old relay or the direct path. Tokens sent to the relay or vault by mistake cannot be recovered (same as v1).

## 16. Failure scenarios

- Owner's balance is short: the token moves zero, the fee on zero is zero, recipients get zero. No revert and no leak (same as v1).
- Fee rate raised between signing and submission: `feeBps > maxFeeBps` reverts the request. The owner signs again.
- Token call reverts partway through a batch: the whole batch reverts, nothing moves.
- `sweep` with no recipient set: reverts, fees stay in the vault.
- Vault's rate read fails: the relay call reverts. It never falls back to a zero fee.

## 17. Priorities and tradeoffs

| Decision | Tradeoff | Why |
| --- | --- | --- |
| Fee taken out of gross by the contract, sender sees "amount plus fee" in the app | Recipient gets gross minus fee onchain | A client cannot dodge the fee, and the sender still sees an exact amount. Rejected: client-computed fee transfers (the contract cannot check an encrypted fee), and a fee charged after the transfer (fails silently when the balance is short) |
| Fee rate lives in the vault, relay stays ownerless | One more contract | The relay keeps its no-owner promise; the vault is the only admin surface |
| Fees to a vault, not a wallet | One more contract and a sweep | A normal wallet could decrypt every fee and recover every amount |
| Lowering applies at once, raising waits | Slightly more logic | Protects users, and a zero-fee emergency stop is instant |
| `maxFeeBps` in every signature | One more signed field | A rate change can never surprise a signed request |
| `sendDirect` for My wallet | One more function | One confirmation instead of sign plus submit |
| Same fee for Pro and Free | No Pro discount at launch | Simple, nothing onchain about who is Pro. A discount later is a second relay pointing at a vault with a lower rate, submitted only by the Agent |

## 18. Testing strategy

Foundry with the existing confidential-token mocks; branch coverage target above 95% on both contracts. Command: `forge test`. Static analysis with Slither.
- Port the v1 relay suite (signatures, nonces, deadlines, ERC-1271, shield, unshield, cancel).
- Fee math: exact split for many rates and amounts, including the largest 64-bit value and amounts under 10000 units.
- Fuzz: for any rate up to 100 and any amounts, `received + fee = debited` and the relay balance is zero.
- Invariants: relay balance zero after every call; vault balance only grows between sweeps; the rate never exceeds 100.
- Fee changes: delay respected, instant decrease, cancel, two-step ownership, `renounceOwnership` disabled.
- Abuse: `sendDirect` by a non-owner, `maxFeeBps` below the rate, wrong recipients, short balance, reentrancy mocks.
- Gas report for batches of 1, 5 and 10 with the fee on, to set the app's per-transaction batch size.

## 19. Pro and later changes

At launch Pro and Free pay the same. Pro's value is that the Agent covers the network fee. If you later want a Pro discount: deploy a second vault at a lower rate and a second relay pointing at it that only the Agent can submit to; Veil's server uses it for Pro wallets only. No Pro list is needed onchain.

## 20. App, panel and rollout (not part of the contract review)

- App: quick send, several people, and sign once all go through `VeilRelayV2`. First use asks once to allow the new contract (same flow as the current Auto-pay setup, with a 90 day permission). The send screens show "Fee 0.3%" and what the recipient gets.
- Owner panel: deploy vault, deploy relay with the vault address, propose and apply fee, sweep.
- Old relay and direct sends stay as a fallback until you switch the address in your environment.
- Testnet check after deploy: a real send at 0% and at a small rate, confirm the vault's swept total equals the expected fees and that no recipient or relayer can read a single fee.

## 21. Third-party libraries

| Library | Already a dependency? | Why |
| --- | --- | --- |
| OpenZeppelin (`EIP712`, `SignatureChecker`, `ReentrancyGuard`, `Ownable2Step`, `SafeERC20`) | Yes | Audited, already used by v1 and payroll |
| Zama FHEVM (`FHE`, `ZamaBscConfig`) | Yes | Needed for arithmetic on encrypted amounts; used by payroll |

## 22. Monitoring

| Event | Alert | Severity |
| --- | --- | --- |
| `FeeProposed` | Always | High (announce to users) |
| `FeeApplied` | Always | Medium |
| `Sent` with a fee | Count and rate only | Info |
| `Swept` | Always | Info |
| Admin transfer events | Always | High |

## 23. Open items for your review

1. Fee delay value at deploy (the payroll contract uses 0 on testnet). Suggested: 0 on testnet, 1 day on mainnet.
2. The initial fee rate and fee recipient (suggested: start at 0%, turn on after a testnet check).
3. Operator permission length for the new relay (suggested: 90 days).
4. Whether the token returns a usable amount to the relay in the way `VeilPayroll` assumes (checked by tests, then on testnet before any real use).
