# VeilRelay: signed sends, shields and unshields that anyone can relay

Status: Draft for review. Target: BNB Smart Chain Testnet (chain 97). Language: Solidity 0.8.24, Foundry, OpenZeppelin 5.x. Companion to `VeilPayroll` (live, unchanged).

## 1. Why this exists

The auto-pay wallet can already pay for rule-based payments (VeilPayroll `pay`/`payMany`, bounded onchain by the owner's encrypted limits) and for signed proof shares (`grantPaymentAuditsBySig`). It cannot pay for anything that has to come from the owner's own balance, because the confidential token only accepts those calls from the holder or an operator, and the token has no signed-send option.

VeilRelay is that missing piece: a tiny, stateless, ownerless contract. The owner signs one typed message that fixes the exact action. Anyone (in practice the auto-pay wallet) can submit it and pay the network fee. The contract checks the signature and performs only what was signed.

## 2. Goals / Non-goals

Goals
- Quick send and several-people send (1 to 10 recipients) from the owner's private balance, without a spending rule.
- Shield (public USDC to private) with an exact signed amount.
- Unshield (private to the owner's own public balance) with an exact signed encrypted amount. Finishing the unshield needs no authorization (see 9).
- The relayer learns nothing it does not need: amounts stay encrypted end to end.
- No admin, no upgrade path, no funds at rest.

Non-goals
- Anything that creates, edits, pauses or approves rules, schedules or "Needs your OK" payments. Those stay in VeilPayroll and stay owner-only.
- Changing which wallet is the agent. Stays in VeilPayroll `setAgent`, owner-only.
- Renewing the owner's operator permission on the token (`setOperator`): only the holder can call it. Not possible here.
- Daya cash out or top up, Transak, and any final transfer of public USDC to an outside address. Not possible to authorize safely here, and excluded by choice.
- Multi-token support. One relay is deployed per token.

## 3. Requirements

Functional
- F1 `send`: move signed encrypted amounts from `owner` to signed recipients through the token.
- F2 `shield`: pull exactly the signed public USDC amount from `owner` and wrap it to `owner`.
- F3 `unshield`: request an unwrap of a signed encrypted amount from `owner` to `owner`.
- F4 `cancel(nonce)`: the owner can burn an unused nonce so a signed request can never be used.

Security (each is a testable assertion)
- S1 No call moves value unless a signature by `owner` (EOA or ERC-1271) covers every parameter that matters.
- S2 A signature works at most once, and not after its deadline. The deadline can be at most 1 hour ahead.
- S3 A signed send cannot change recipient, recipient order, amount handle, or encrypted-input proof.
- S4 `shield` pulls exactly the signed amount, rounded down to the token rate, and leaves zero USDC in the relay.
- S5 `unshield` can only target the owner's own address.
- S6 The relay has no owner, no pause, no upgrade, no way to send its own funds, and holds no value at rest.
- S7 The submitter has no extra power. Any address can submit the same signed request with the same result.

## 4. Terminology and actors

- Owner: holds cUSDC and USDC. Signs. Trusted for their own funds only.
- Relayer: any address that submits a signed request and pays gas. Normally the auto-pay wallet. Untrusted: it can delay or skip a request, never alter it.
- Token: the cUSDC wrapper at a fixed address (ERC-7984 wrapper, upgradeable by its own admin). Trusted dependency.
- Underlying: the token's public USDC, read from the token at construction.
- Operator permission: the owner's `token.setOperator(relay, until)`. Without it, `send` and `unshield` revert at the token.

| Actor | Onchain/offchain | Trust | Can do |
| --- | --- | --- | --- |
| Owner | Onchain | Trusted for self | Sign requests, set/revoke operator and USDC allowance, `cancel` a nonce |
| Relayer / auto-pay wallet | Onchain | Untrusted | Submit a valid signed request, pay gas |
| Anyone else | Onchain | Untrusted | Submit a valid signed request (same result) |
| Token admin | Onchain | Trusted dependency | Token-level pause/upgrade (outside this contract) |

## 5. Language and runtime

Solidity 0.8.24 (checked arithmetic), `evm_version = cancun`, Foundry, OpenZeppelin `EIP712`, `SignatureChecker`, `SafeERC20`, `ReentrancyGuard`. No FHE library import: encrypted values cross as `bytes32` handles and `bytes` proofs and are passed straight to the token, which verifies them.

## 6. Transaction and execution model

Each function is atomic. Order inside every function: validate public inputs, check deadline, consume nonce, verify signature, then make the external calls (CEI). All external calls go to the immutable token or its underlying. `nonReentrant` on every external function.

Encrypted-input binding. The owner encrypts each amount in the browser for `(token, relay)`, so the token's `FHE.fromExternal` accepts it when the relay is the caller. The proof is therefore only usable through this relay, and only for the handles it contains.

## 7. Chain standards and interfaces

- ERC-7984 confidential token and its ERC-20 wrapper extension, as deployed (verified on Sourcify):
  - `confidentialTransferFrom(address from, address to, bytes32 handle, bytes proof)`: caller must be `from` or an operator.
  - `wrap(address to, uint256 amount)`: pulls `amount - amount % rate()` underlying from `msg.sender`.
  - `unwrap(address from, address to, bytes32 handle, bytes proof) returns (bytes32)`: caller must be `from` or an operator.
  - `finalizeUnwrap(bytes32, uint64, bytes)`: permissionless, pays the requester recorded at unwrap time.
  - `rate()`, `underlying()`.
- EIP-712 typed data and ERC-1271 for smart-contract wallets.

## 8. Architecture and flow of funds

```mermaid
sequenceDiagram
  participant O as Owner (browser)
  participant R as Relayer (auto-pay wallet)
  participant X as VeilRelay
  participant T as cUSDC token
  participant U as USDC
  O->>O: encrypt amounts for (token, relay), sign typed data
  O->>R: signed request (no amounts in the clear)
  R->>X: send / shield / unshield + signature
  X->>X: deadline, nonce, signature
  alt send
    X->>T: confidentialTransferFrom(owner, recipient_i, handle_i, proof)
  else shield
    X->>U: transferFrom(owner, relay, rounded)
    X->>T: wrap(owner, rounded)
  else unshield
    X->>T: unwrap(owner, owner, handle, proof)
  end
```

| Step | Who moves what | Invariant |
| --- | --- | --- |
| send | Token moves owner cUSDC to each recipient | Only signed recipients and handles; relay never holds cUSDC |
| shield: pull | USDC owner to relay | Exactly `rounded`; relay balance rises by `rounded` |
| shield: wrap | Relay USDC to token, cUSDC minted to owner | Relay USDC balance returns to its prior value (zero) |
| unshield | Token burns owner cUSDC, records owner as payee | Public USDC is paid later by `finalizeUnwrap` to the recorded owner |

Resting-state invariant: the relay holds no USDC and no cUSDC between transactions. It has no function that sends its own balance.

Dependencies: the token (fixed), its underlying USDC (fixed, read at construction), the Zama input verifier (called by the token).

## 9. Contract design

Roles: none. No owner, no admin, no pauser, nothing to rescue. Anyone may relay. Owners protect themselves by revoking the operator permission or the USDC allowance, or by cancelling a nonce.

Immutables: `TOKEN` (address), `UNDERLYING` (address, read from the token). Constants: `MAX_BATCH = 10`, `MAX_TTL = 1 hours`.

Storage: `mapping(address owner => mapping(uint256 nonce => bool)) usedNonce`. Nothing else.

Typed data (domain name `VeilRelay`, version `1`, this chain and contract):

```
Send(address owner,address[] recipients,bytes32[] amounts,bytes inputProof,uint256 nonce,uint256 deadline)
Shield(address owner,uint256 amount,uint256 nonce,uint256 deadline)
Unshield(address owner,bytes32 amount,bytes inputProof,uint256 nonce,uint256 deadline)
```

Writes:

| Function | Caller | State | Events | Reverts |
| --- | --- | --- | --- | --- |
| `send(owner, recipients[], amounts[], inputProof, nonce, deadline, sig)` | Anyone | `usedNonce` | `Sent(owner, nonce, count)` | deadline passed or more than `MAX_TTL` away; length 0, over `MAX_BATCH` or mismatched; zero owner or recipient; recipient equals owner; nonce used; bad signature; token call reverts (for example no operator permission) |
| `shield(owner, amount, nonce, deadline, sig)` | Anyone | `usedNonce` | `Shielded(owner, nonce, amount)` | as above; amount 0; amount below one token rate; USDC allowance or balance too low |
| `unshield(owner, amount, inputProof, nonce, deadline, sig)` | Anyone | `usedNonce` | `Unshielded(owner, nonce, requestId)` | as above; token call reverts |
| `cancel(nonce)` | Owner only (`msg.sender`) | `usedNonce` | `Cancelled(owner, nonce)` | nonce already used |

Reads: `usedNonce(owner, nonce)`, `DOMAIN_SEPARATOR()`, `TOKEN`, `UNDERLYING`.

Pseudocode (shield):

```
require(deadline >= now && deadline <= now + MAX_TTL)
require(!usedNonce[owner][nonce]); usedNonce[owner][nonce] = true
verify(owner, hash(Shield(owner, amount, nonce, deadline)), sig)
rate = token.rate(); rounded = amount - amount % rate; require(rounded > 0)
USDC.safeTransferFrom(owner, this, rounded)
USDC.forceApprove(token, rounded)
token.wrap(owner, rounded)
USDC.forceApprove(token, 0)
```

`send` loops `token.confidentialTransferFrom(owner, recipients[i], amounts[i], inputProof)`. `unshield` calls `token.unwrap(owner, owner, amount, inputProof)` and emits the returned request id.

Errors: `DeadlineExpired`, `DeadlineTooFar`, specific errors (`InvalidOwner`, `InvalidAmount`, `InvalidBatchSize`, `InvalidRecipient` and others), `NonceUsed`, `InvalidSignature`.

## 10. Specification notes

- A confidential transfer that exceeds the owner's balance moves zero and does not revert. A signed send can therefore "succeed" and move nothing. The app reads the transfer result and says so. The contract cannot know.
- The batch uses one encrypted-input proof for all handles, like `payMany`.

## 11. Deployment

Constructor `VeilRelay(address token)`: reverts on zero address; reads `underlying()`. One deployment per token. Deployed by the project owner from their own key with the Foundry script (as VeilPayroll was); the new address goes in `NEXT_PUBLIC_VEIL_RELAY_ADDRESS`. No post-deploy configuration, no keys, nothing to hand over.

## 12. Upgradeability

None. Immutable. Migration story: deploy a new relay at a new address and point the app at it; owners revoke the old operator permission and USDC allowance. The old relay has no balance and no admin, so leaving it alone is harmless.

## 13. Key management and signing

The owner signs with their wallet key (EOA or ERC-1271). The relayer key is the existing auto-pay key, which gains no new onchain power. Replay protection: random 256-bit unordered nonce per request, deadline at most 1 hour, EIP-712 domain with chain id and contract address.

## 14. Security considerations

| Vulnerability | Applicable? | Mitigation |
| --- | --- | --- |
| Reentrancy | Yes (calls to token and USDC) | CEI plus `nonReentrant`; only fixed trusted callees |
| Access control | Yes | No privileged role. Value moves only with an owner signature. `cancel` is `msg.sender` only |
| Integer overflow | Checked | No `unchecked` blocks |
| Unchecked external call | Yes | `SafeERC20` for USDC; token calls revert on failure |
| Fee-on-transfer / rebasing | Possible in principle | USDC is plain; shield pulls an exact amount and wraps exactly that, a mismatch reverts at the token |
| Signature replay | Yes | Unordered nonce consumed before the signature check's effects, deadline, chain id, contract address in the domain |
| Signature malleability | Yes | OZ `SignatureChecker` (rejects high-s) |
| Front-running / MEV | Yes | A copied request gives the same result. Substituting any field breaks the signature |
| Flash loan / oracle | No | None used |
| Denial of service | Limited | Batch capped at 10; a bad relay attempt costs only the relayer's gas |
| Delegatecall / proxy | No | None. (The token is a proxy under its own admin: see trust model) |
| Timestamp dependence | Yes | Deadline only; tolerance of seconds is fine |
| Approval persistence | Yes | The relay never keeps a USDC approval to the token (reset to 0 after wrap). The owner's allowance to the relay is theirs to size and revoke |
| Centralization | Low | No admin. Residual: the token's admin |
| Griefing the owner | Yes | A third party can relay a signed request early. It still only does what was signed |

## 15. Trust model and threat analysis

| Party | Worst case if compromised | Mitigation | Detection |
| --- | --- | --- | --- |
| Relayer key | Delay or skip requests; spend its own gas. It cannot alter or invent one | Owners can use the normal path any time | Missing events |
| Owner key | Owner's own funds, as always | Wallet security | n/a |
| Token admin | Could upgrade or pause the token itself (affects every holder, with or without the relay) | Outside this contract | Token events |
| Relay contract bug | Operator permission lets it move the owner's cUSDC, and the USDC allowance lets it pull USDC | Immutable single-purpose code, review, tests, small surface, owners size the allowance and set an operator expiry | `Sent`, `Shielded`, `Unshielded` events |
| Compromised web app | Could ask for a signature over bad parameters | The wallet shows recipients and handles; the app's review screen shows amounts before signing | n/a |

## 16. Emergency response

There is no pause or rescue because there is nothing to pause or rescue. An owner stops the relay for themselves by `token.setOperator(relay, 0)` and by setting the USDC allowance to the relay to 0. A single signed request is killed with `cancel(nonce)`. If a bug is found, every owner revokes and the app points at a new deployment.

## 17. Failure scenarios

- Token call reverts mid-batch: the whole `send` reverts, nothing moves, the nonce stays unused (state rolls back), the owner can retry.
- Owner balance too low: the token moves zero for that line. The transaction succeeds. The app reads the result and reports "not sent".
- Operator permission expired: the token reverts. The app shows "turn Sending permission back on".
- Allowance too low for shield: `transferFrom` reverts, nothing moves.
- Relayer out of gas or offline: nothing happens. The owner falls back to paying gas themselves.

## 18. Priorities and tradeoffs

| Decision | Tradeoff | Rationale |
| --- | --- | --- |
| New stateless contract vs token operator for the agent | One more contract to trust | Operator for the agent would let it spend the whole private balance with only server-side limits. This enforces exact parameters onchain |
| Immutable, ownerless | No emergency switch | Nothing to administer; the only emergency is the owner's own revoke |
| Encrypt for `(token, relay)` and pass the proof straight to the token | Proof usable only through this relay | No FHE code in the relay at all. Smaller surface. The server never sees amounts |
| Unordered random nonces | Cancel is per nonce | Several signed requests can be in flight; no head-of-line blocking |
| Batch of 10 | Needs a new signature per 10 | Matches the FHE complexity budget `payMany` already uses |
| Unshield only to self | No send-to-other-wallet in one step | Keeps a safe path small. Sending out stays a normal public transfer by the owner |
| Anyone may relay | A third party can submit early | Result is identical; avoids a relayer allowlist to maintain |
| One relay per token | Redeploy for a new token | Smallest attack surface |

Rejected: giving the agent token operator permission; extending VeilPayroll (it is live and has an admin); `permit`-style USDC approvals (the mock USDC has no permit).

## 19. Testing strategy

Foundry (`forge test`), with the existing mock confidential token extended with `wrap`, `unwrap` and a mock USDC:
- Happy path for send (1 and 10 recipients), shield (with a non-trivial rate), unshield.
- Reverts: expired and too-far deadline, reused nonce, tampered recipient, order, handle, proof, amount, owner, wrong signer, ERC-1271 accept and reject, zero addresses, recipient equals owner, empty and oversized batch, no operator permission, low allowance.
- `cancel`: only the owner, burns the nonce, blocks a later submit.
- Fuzz: rounding in shield (`relay USDC balance == 0` after every call), nonce uniqueness, arbitrary signer never succeeds.
- Invariant: relay USDC balance is zero after every call; relay never holds cUSDC.
- Slither with no High findings. Coverage target: all branches of the four functions.
- Command: `forge test`.

## 20. Third-party libraries

| Lib | Version | Already a dependency? | Why |
| --- | --- | --- | --- |
| OpenZeppelin `EIP712`, `SignatureChecker`, `SafeERC20`, `ReentrancyGuard` | repo's 5.x | Yes | Audited, already used by VeilPayroll |

## 21. Monitoring

`Sent`, `Shielded`, `Unshielded`, `Cancelled` events. Alert on: a burst of reverts from one relayer, any `Cancelled` followed by a successful use of the same nonce (must be impossible), and the auto-pay wallet's BNB balance.

## 22. Off-chain parts (context, not part of the contract)

- The relay route submits requests only for owners who have already approved the auto-pay wallet in VeilPayroll (`isAgent`) and have not paused it. It simulates before sending and rate-limits.
- A finalize route submits `finalizeUnwrap` for an unshield. It is permissionless and pays the owner recorded at unwrap time.
- The setup top-up changes to a single sized drip per wallet, plus a small allowance for Shield and Sending-permission renewals that cannot be paid any other way.

## 23. Worked example: send 25 USDC to Ada

1. Owner has turned on auto-pay and given the relay sending permission (`setOperator(relay, until)`).
2. App encrypts 25 for `(token, relay)`, getting handle `h` and proof `p`.
3. Owner signs `Send(owner, [Ada], [h], p, nonce, deadline)`. No gas, no funds move.
4. The auto-pay wallet calls `send(owner, [Ada], [h], p, nonce, deadline, sig)` and pays gas.
5. The relay checks deadline and nonce, verifies the signature, and calls `token.confidentialTransferFrom(owner, Ada, h, p)`. `Sent` is emitted. The app reads the transferred handle and shows "Sent".

## Action items

(none yet)
