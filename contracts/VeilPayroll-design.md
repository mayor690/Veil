# VeilPayroll v2: design

## 1. Metadata

- **Status:** Draft, waiting for your confirmation
- **Target chain:** BNB Smart Chain Testnet (97) tomorrow. BNB mainnet later, once Zama is live there (planned Q1 2027).
- **Language / toolchain:** Solidity 0.8.24, Foundry, Zama FHEVM library 0.14.9, OpenZeppelin 5.x (new dependency, see section 21)
- **Authors:** you and Arc Studio
- **Replaces:** the `VeilPayroll` deployed at `0xfF2AF9cece22cb658d1B626c9024588DF2E301C8`. It stays live and readable.
- **Reviews:** [ ] Design (you)  [ ] Security (the review pipeline, then a paid third-party audit before mainnet)  [ ] Ops (keeper and admin keys)

## 2. Action items

- [ ] You: give me the **admin wallet address** (needed before the deploy, not before the build) (a wallet only you control). It can only change the fee and pause new schedules. I will not use the shared deploy wallet for this.
- [ ] You: confirm the assumptions in section 19.
- [ ] Me, after you confirm: write the contract, run the review and tests, deploy, then update the app (new address, new ABI, schedules screen, batch share, expiring links).

## 3. Goals and non-goals

**Goals**
1. **Schedules that run themselves.** An owner creates a schedule once. The auto-pay wallet runs it on each due date with no signature. The contract, not the server, decides when and how much.
2. **Share proofs in one confirmation,** including by the auto-pay wallet, with an expiry the app honors.
3. **Pay several people in one confirmation** without a schedule.
4. **A fee that is built in and set to 0%,** capped and changeable later by a separate admin.
5. Everything from v1 keeps working with the same behavior: encrypted limits, encrypted amounts, held-for-approval, no revert on a refused payment.

**Non-goals**
- No upgradeability. A future change is another new contract.
- No migration of v1 policies, schedules or payments. They stay at the old address, read-only in the app.
- No cryptographic proof expiry or revocation. See sections 16 and 20.
- No on-chain @usernames, no price oracle, no custody of funds. Funds never sit in the contract.
- The admin cannot move money, read amounts, or stop a running schedule.

## 4. Requirements

**Functional**
- F1. Create, pause, resume and delete schedules. Delete is permanent (see `deleteSchedule`); pause is the reversible option. Cadence: once, daily, weekly, every two weeks, monthly (a fixed day of the month, 1 to 28).
- F2. A due schedule can be run by its owner or by an agent the owner approved. It pays every line using the same limit, approval-threshold and fee rules as `pay`.
- F3. A schedule too big for one transaction runs in chunks. It cannot pay a line twice or an occurrence twice.
- F4. Share many payments with one wallet in one transaction, signed once by the owner and submitted by anyone (including the auto-pay wallet).
- F5. A share can carry an expiry time. The contract records it publicly. The app enforces it.
- F6. Pay up to 10 recipients in one transaction, signed by the owner or an approved agent.
- F7. Fee: one fee policy for every paid run. `feeBps` (0 at launch, never above 100), a recipient, a delay before a change takes effect. It applies the same way to `pay`, `payMany` and every schedule line, whether the owner or an agent submits. It is always charged to the owner, in the confidential USDC token, on top of the amount. The agent never pays it. Fees on cash out are a separate, later feature and are not part of this contract.

**Security (each one is a test)**
- S1. No path pays outside a policy's encrypted daily and weekly limits, or to a recipient not on the policy.
- S2. A schedule never pays before `nextDue`, never twice for one occurrence, and never pays a line twice in one occurrence.
- S3. Only the owner or an approved agent can run the owner's schedules or pay from the owner's policies. A random caller cannot.
- S4. A share signature cannot be replayed, used after its deadline, used for another owner, another auditor, other payments, or another chain.
- S5. The admin can only change the fee (after the delay, capped) and pause creation of new schedules. It cannot touch funds, schedules, policies or proofs.
- S6. Funds never rest in the contract.
- S7. A refused or limited payment never reverts, so an observer learns nothing about limits.

## 5. Terminology and actors

| Term | Meaning |
| --- | --- |
| Owner | The wallet whose funds are paid. Holds the confidential token and approves this contract as its operator. |
| Policy | Encrypted limits and a recipient list. Unchanged from v1. |
| Schedule | A saved payment plan under one policy: recipients, encrypted amounts, cadence, next due time. |
| Occurrence | One run of a schedule, all lines paid. |
| Chunk | Part of one occurrence, up to 10 lines in one transaction. |
| Agent / keeper | A wallet the owner approved. It can pay under policies and run due schedules. It cannot read amounts or share proofs. |
| Admin | One wallet, separate from every owner. Fee and "pause new schedules" only. |

| Actor | Where | Trust | Can do |
| --- | --- | --- | --- |
| Owner | wallet | trusted for own funds | everything on own policies, schedules, shares |
| Agent | server key | semi-trusted | pay within limits, run due schedules |
| Admin | wallet | semi-trusted | set fee (delayed, capped), pause new schedules |
| Fee recipient | address | none | receives fees |
| Auditor | wallet | untrusted | reads only what the owner shared |
| Anyone | any | untrusted | submit an owner-signed share request, read public data |

## 6. Language and runtime

- Solidity 0.8.24 (checked arithmetic), Cancun EVM, matching `foundry.toml`.
- Built on `ZamaBscConfig` and the ERC-7984 confidential token, as in v1.
- v1 is preserved as-is in `contracts/src/legacy/VeilPayrollV1.sol` (renamed `VeilPayrollV1`) so the deployed contract can still be verified and read.

## 7. Execution model

Each call is atomic. External calls only go to the trusted confidential token. State that guards repetition (`cursor`, `nextDue`, nonces) is written **before** the token call (checks, effects, interactions). `nonReentrant` is added on `pay`, `payMany`, `executeSchedule`.

## 8. Standards and interfaces

- ERC-7984 confidential token (`confidentialTransferFrom`, `isOperator`). Same slice as v1.
- EIP-712 typed data for the share request. ERC-1271 for smart-wallet owners, through OpenZeppelin `SignatureChecker`.
- Google and email wallets from Privy are ordinary key wallets, so they work with the same signature.

## 9. Architecture

```mermaid
sequenceDiagram
  participant O as Owner
  participant V as VeilPayroll v2
  participant K as Agent / keeper
  participant T as Confidential token
  O->>V: createSchedule(policy, lines, cadence, firstDue) once
  Note over V: amounts stored encrypted, owner can read them
  loop each due date
    K->>V: executeSchedule(owner, id, maxLines)
    V->>V: check due, active, not paused, cursor
    V->>T: confidentialTransferFrom(owner, recipient, amount) per line
    V-->>K: events, nextDue moves forward
  end
  O->>V: sign share request (EIP-712)
  K->>V: grantPaymentAuditsBySig(...)
```

**Flow of funds**

| Step | Who moves what | Invariant |
| --- | --- | --- |
| Pay / payMany / schedule line | token moves owner to recipient, up to the limits | contract balance stays 0, spend counters count only what moved |
| Fee (when on) | token moves owner to fee recipient, on top | fee is never taken without a payment having moved |
| Share | no funds | only permissions change |

**Resting state:** the contract holds no tokens and no native coin.

**Dependencies:** the confidential token at the constructor address, the Zama coprocessor, the app's agent key for running schedules.

## 10. Contract design

### Roles

| Role | Holder | Permissions | Why |
| --- | --- | --- | --- |
| admin (`Ownable2Step` owner, rotatable at any time: the current admin proposes a new wallet, the new wallet accepts) | your admin wallet | `proposeFee`, `applyFee`, `setScheduleCreationPaused`, two-step transfer | fee and a safety stop, nothing else |
| owner (per account) | each user | own policies, schedules, agents, shares | the funds are theirs |
| agent (per owner) | approved by that owner | `pay`, `payMany`, `executeSchedule` for that owner | automation |

### Storage (new or changed; the rest is v1)

| Variable | Type | Notes |
| --- | --- | --- |
| `feeBps` | `uint16` | 0 at launch, at most `MAX_FEE_BPS` (100) |
| `feeRecipient` | `address` | required when `feeBps > 0` |
| `pendingFee` | `{uint16 bps; address to; uint64 effectiveAt}` | the proposed change |
| `FEE_DELAY` | `uint64 immutable` | set at deploy, 0 to 7 days |
| `schedulesPaused` | `bool` | only blocks creating new schedules |
| `scheduleCount[owner]` | `uint256` | ids start at 1 |
| `_schedules[owner][id]` | `Schedule` | below |
| `shareNonce[owner]` | `uint256` | replay protection |
| `proofExpiry[id][auditor]` | `uint64` | 0 means no expiry |

```solidity
struct ScheduleLine { address recipient; euint64 amount; }
struct Schedule {
  bool exists; bool active; bool catchUp;
  uint8 cadence;          // 0 once, 1 daily, 2 weekly, 3 every two weeks, 4 monthly
  uint8 anchorDay;        // monthly: 1 to 28
  uint16 cursor;          // next line to pay in the current occurrence
  uint32 runsDone;
  uint64 nextDue;         // unix seconds
  uint64 endAt;           // 0 means no end
  uint256 policyId;
  string name;            // public, at most 64 bytes
  ScheduleLine[] lines;   // at most 25
}
```

### Modifiers and guards

| Name | Guard |
| --- | --- |
| `onlyOwnerOrAgent(owner)` | `msg.sender == owner` or `isAgent[owner][msg.sender]` |
| `nonReentrant` | OpenZeppelin |
| `onlyOwner` | admin only (OpenZeppelin `Ownable2Step`) |

### Functions: writes

| Function | Caller | Does | Reverts when |
| --- | --- | --- | --- |
| `createPolicy`, `updatePolicy`, `setPolicyActive`, `setRecipient`, `setAgent`, `setPaused`, `approvePayment`, `declinePayment` | as v1 | unchanged | as v1 |
| `pay(owner, policyId, recipient, amount, proof)` | owner or agent | as v1, now with the fee step | as v1 |
| `payMany(owner, policyId, recipients[], amounts[], proof)` | owner or agent | one input proof, up to 10 payments, each through the same path as `pay` | more than 10, length mismatch, any recipient not allowed, paused, not operator |
| `createSchedule(policyId, name, cadence, anchorDay, firstDue, endAt, catchUp, recipients[], amounts[], proof)` | owner | stores a schedule, owner and contract can read the amounts | creation paused, empty or over 25 lines, recipient not on policy, `firstDue` more than 5 minutes in the past, bad cadence or day, bad name |
| `setScheduleActive(id, active)` | owner | pause or resume | unknown schedule |
| `deleteSchedule(id)` | owner only (never an agent or the admin) | permanently deletes the schedule: clears its name, every line and its encrypted amounts, and its timing, so it can never run or be revived. Works at any time, including halfway through a run (lines not yet paid are discarded; payments already made stay). The id is never reused. | unknown or already deleted schedule |
| `executeSchedule(owner, id, maxLines)` | owner or agent | pays up to `maxLines` (1 to 10) from `cursor`, finishes the occurrence, moves `nextDue` | not due, inactive, owner paused, policy inactive, not operator, nothing left to do |
| `grantPaymentAudit(id, auditor)` | owner | as v1, no expiry | as v1 |
| `grantPaymentAudits(ids[], auditor, expiresAt)` | owner | shares up to 50 payments, records expiry | not owner of any listed payment, zero auditor |
| `grantPaymentAuditsBySig(owner, ids[], auditor, expiresAt, deadline, sig)` | anyone | verifies the owner's EIP-712 signature (ERC-1271 supported), uses and bumps `shareNonce`, then shares | expired deadline, bad signature, wrong nonce |
| `grantPolicyAudit(id, auditor)` | owner | as v1 | as v1 |
| `proposeFee(bps, to)` / `applyFee()` | admin | schedules a change, then applies it after `FEE_DELAY` | bps above 100, nonzero fee with zero recipient, early apply |
| `setScheduleCreationPaused(bool)` | admin | stops new schedules only | none |

Pseudocode for the part that matters:

```
executeSchedule(owner, id, maxLines):
  require owner-or-agent; require !paused[owner]; nonReentrant
  s = schedule(owner, id); require s.active && now >= s.nextDue
  require policy(owner, s.policyId).active; require token.isOperator(owner, this)
  n = min(maxLines, 10, s.lines.length - s.cursor); require n > 0
  start = s.cursor
  s.cursor += n                       // effects first
  for i in start .. start+n-1:
     line = s.lines[i]
     if isRecipientAllowed[owner][policyId][line.recipient]: _pay(owner, policyId, line.recipient, line.amount)
     else emit LineSkipped(owner, id, i)
  if s.cursor == s.lines.length:      // occurrence finished
     s.cursor = 0; s.runsDone++; due = s.nextDue
     advance nextDue by cadence (monthly: same day next month)
     if !catchUp: skip forward while nextDue + interval <= now   // at most 64 steps
     if cadence == once || (endAt != 0 && nextDue > endAt): s.active = false
     emit ScheduleRun(owner, id, due, runsDone)
```

`_pay` is the v1 payment path (split by approval threshold, settle within day and week limits, record, share with owner) plus the fee step:
`fee = FHE.mul(FHE.div(moved, 10_000), feeBps)`, taken only when `feeBps > 0`, and counted in the spend. Dividing first cannot overflow. It loses less than $0.01 per payment.

### Functions: reads

`getSchedule(owner, id)` (meta), `getScheduleLines(owner, id)` (recipients and encrypted amount handles), `scheduleCount`, `isScheduleDue(owner, id)`, `proofExpiry`, plus every v1 view.

### Events

| Event | When |
| --- | --- |
| `ScheduleCreated(owner, id, policyId, cadence, nextDue)` | create |
| `ScheduleActiveSet(owner, id, active)` / `ScheduleDeleted(owner, id)` | pause or resume, permanent delete |
| `ScheduleChunk(owner, id, fromLine, toLine)` | each chunk |
| `ScheduleRun(owner, id, dueAt, runsDone)` | occurrence finished |
| `LineSkipped(owner, id, lineIndex)` | recipient no longer allowed |
| `AuditGranted(owner, auditor, id, isPayment)` | any share. Same signature as v1, so existing proof discovery works unchanged. |
| `AuditExpiry(owner, auditor, id, expiresAt)` | emitted with `AuditGranted` for every payment share. 0 means no expiry. |
| `FeeProposed(bps, to, effectiveAt)` / `FeeApplied(bps, to)` | fee changes |
| `ScheduleCreationPaused(bool)` | admin stop |

All v1 events stay with the same fields.

## 12. Deployment and initialization

- Constructor: `(confidentialToken, admin, feeDelay)`. The token is cUSDCMock on testnet. The admin is the wallet you give me. `feeDelay` is 0 on testnet so changes can be tried, and 2 days on mainnet.
- Genesis: `feeBps = 0`, `schedulesPaused = false`. The deploy wallet holds no role.
- After deploy: the app is pointed at the new address, each owner approves the contract as operator on the token once (the existing "Allow Veil" step), and the auto-pay wallet is approved again with `setAgent`.

## 13. Upgradeability and migration

Not upgradeable. **Contract switch:** new address, old one read-only. The app reads old payments, rules and shared proofs from the old address, and everything new from the new one. Nothing is copied over. Owners recreate their rules and schedules. Running both side by side is safe because they share nothing.

## 14. Keys and signing

| Key | Holds | Kind |
| --- | --- | --- |
| Admin wallet | fee and creation pause | cold, rarely used |
| Auto-pay (agent) key | pay and run schedules for owners who approved it | hot, on the server |
| Owner wallets | their own funds and shares | user |

Share requests use EIP-712 with `owner`, `ids` hash, `auditor`, `expiresAt`, `nonce`, `deadline`, under a domain of name, version, chain id and this contract's address. A used nonce can't be reused.

## 15. Security considerations

**What "permanent delete" means.** The contract forgets the schedule: its name, lines, encrypted amounts and timing are erased and it can never run again. The chain still keeps the history: the creation transaction, the public payee addresses and name it emitted, and every payment already made. Nothing on a public chain can be erased from that history.

| Vulnerability | Applicable? | Mitigation |
| --- | --- | --- |
| Reentrancy | yes, calls into the token | state before calls, `nonReentrant`, token is trusted |
| Access control | yes | the role table above, tests for every function |
| Overflow | checked | `unchecked` only for loop counters. Fee math divides first. |
| Unchecked external call | yes | the token returns a handle that is used, not a bool |
| Fee-on-transfer tokens | no | one fixed confidential token |
| Signature replay | yes, share by signature | nonce, deadline, domain with chain id and contract |
| Front-running | low | a submitted share can only do what the owner signed. Schedule timing is public anyway. |
| Oracle / flash loan | no | none used |
| Denial of service | yes | bounded lines (25), chunks (10), shares (50), catch-up loop (64) |
| Delegatecall / proxy | no | none |
| Timestamp dependence | yes | minutes of drift matter little for payroll. Not used for randomness. |
| Approval persistence | yes | operator approval is on the token and is the owner's to remove |
| Centralization | yes | admin limited, capped, delayed, two-step. See section 16. |
| Gas of FHE operations | yes, new | chunk size is chosen from measured gas on testnet before the app sets it |
| Stuck schedule | yes, new | owner can pause it, or delete it permanently. An unrunnable line is skipped, not fatal. |

## 16. Trust model and threat analysis

| Actor | Worst case if compromised | Mitigation | Detection |
| --- | --- | --- | --- |
| Admin key | sets the fee to 1% after the delay, or blocks new schedules | cap, delay, two-step transfer. Cannot touch funds or existing schedules. | `FeeProposed`, `ScheduleCreationPaused` |
| Agent key | pays the owner's recipients, early or repeatedly, only inside the owner's encrypted limits and allowed recipients. Cannot run a schedule before it is due. Cannot share proofs. | tight limits, tight recipient lists, owner can `setAgent(false)` | `PaymentSubmitted` with the agent as submitter |
| Owner key | everything of the owner | normal wallet hygiene | n/a |
| Auditor | keeps what they already decrypted | none possible (section 20) | `AuditGranted` |

**Proof expiry is advisory.** Zama permissions cannot be revoked, so an auditor who read a number keeps it. `expiresAt` is public and signed by the owner. Veil's app stops showing amounts and stops accepting the link after it. Say so in the app.

## 17. Emergency response

- Owner stop: `setPaused` (v1) halts all of that owner's payments and schedule runs. `setScheduleActive(false)` halts one.
- Admin stop: no new schedules. Existing ones continue by design.
- Agent compromise: owners call `setAgent(agent, false)`. The app can offer this in one tap.
- Fee misuse: the delay gives time to react, and owners can move to another contract.
- There is no rescue function because the contract holds nothing.

## 18. Failure scenarios

| What happens | Result |
| --- | --- |
| A limit blocks a line | it settles zero, no revert, the occurrence continues |
| The owner's balance is too low | the token moves zero. Nothing is double counted. |
| The keeper dies mid-occurrence | `cursor` remembers. The next call continues from there. |
| The keeper is down for days | with catch-up on, it runs each missed occurrence. With it off, it runs once and skips ahead. |
| A recipient was removed from the policy | that line is skipped with an event |
| Operator approval removed | the call reverts, `nextDue` and `cursor` unchanged, so it can run after approval returns |
| Policy paused | the call reverts, nothing moves |
| The owner deletes a schedule mid-run | the remaining lines are discarded and no further call can run it. Payments already made stay. A later `executeSchedule` reverts with `UnknownSchedule`. |
| The agent tries to delete a schedule | reverts. Only the owner can delete. |
| A share transaction is submitted twice | the second fails on the nonce |

## 19. Priorities, tradeoffs and assumptions

| Decision | Chosen | Rejected | Why |
| --- | --- | --- | --- |
| Where schedules live | on-chain, encrypted amounts | server-held approvals | you chose it. The contract enforces time and limits, and a server breach cannot run extra payments. |
| Who runs a schedule | owner or approved agent | anyone | keeps control with the owner. Can be opened later. |
| Share by agent | owner-signed EIP-712 request | standing agent permission | an agent that can share could expose every amount if its key leaked. A signature covers one request. |
| Fee | on top of the amount, off by default | taken out of the recipient | recipients get the exact amount sent |
| Fee math | divide, then multiply | multiply, then divide | cannot overflow |
| Monthly cadence | same day, 1 to 28 | last day of month | no calendar edge cases |
| Upgradeability | none | proxy | you chose it. Fewer ways for the admin to go wrong. |

**Assumptions I am making. Tell me if any is wrong.**
1. Fee cap is 1% (100 bps), fee delay is 0 on testnet and 2 days on mainnet.
2. At most 25 lines per schedule, 10 lines per chunk, 50 payments per share.
3. A schedule is always under one policy, so the policy's limits and approval threshold apply to it.
4. If an amount is above the policy's approval threshold, the schedule run holds it for approval exactly like `pay` does.
5. Catch-up is on by default.
6. v1 history is not migrated.
7. The agent that runs schedules is the same auto-pay wallet already in the app, but it must be approved again on the new contract.

## 20. Testing strategy

- Foundry, using the existing `MockConfidentialToken`, plus a mock for ERC-1271.
- Existing 35 v1 tests are carried over and must pass unchanged.
- New unit tests for every function and every revert in section 10, events included.
- Property and fuzz tests: schedule never pays early, never twice; cursor and nextDue invariants for every cadence; monthly date math across leap years and month ends; fee math at the edges (0, 1 unit, max uint64); share signature replay and tamper cases.
- Fork test on BNB Testnet before the live deploy, then a gas measurement for chunk sizes 1, 5 and 10.
- Delete tests: only the owner can delete (agent, admin and strangers revert); a deleted schedule cannot run, resume or be read; deleting halfway through a run discards the rest; the id is not reused; deleting twice reverts.
- Slither, and the full review pipeline. A paid third-party audit before mainnet.
- Command: `forge test -vv` and `forge test --gas-report`.

## 21. Third-party libraries

| Library | Version | Already a dependency? | Why |
| --- | --- | --- | --- |
| `@fhevm/solidity` | 0.14.9 | yes | FHE operations |
| `@openzeppelin/contracts` | 5.x | **no, I will add it** (needs your OK, it changes `package.json` and `remappings.txt`) | `Ownable2Step`, `ReentrancyGuard`, `EIP712`, `SignatureChecker`. Audited, so I don't write signature code myself. |

## 22. Monitoring

| Signal | Alert |
| --- | --- |
| `ScheduleRun` missing past `nextDue` plus 1 hour | keeper is down, high |
| `FeeProposed` | someone changed the fee, high |
| `AgentSet` false | agent removed, info |
| `LineSkipped` | a schedule has a removed recipient, info |
| Keeper wallet balance low | low gas, medium (shown in the owner panel) |

## 23. Worked example: weekly team payroll

1. You create "Friday payroll": policy 1, weekly, first due Friday 09:00, 6 lines. One transaction. Amounts are encrypted.
2. Friday 09:01 the auto-pay wallet calls `executeSchedule(you, 1, 6)`. Six payments are recorded, `nextDue` moves a week, `ScheduleRun` fires. You sign nothing.
3. The next week it repeats. If a line goes over the approval threshold it is held and you approve it from Activity.
4. Your accountant needs proof: you sign one share request for the last 30 payments with an expiry. The auto-pay wallet submits it. They open one receipt. After the expiry the app stops showing it to them.

## N/A sections

- Specification tables per feature area: no baseline spec is being implemented.
- Message encoding and cross-chain types: this contract has no cross-chain messages.
