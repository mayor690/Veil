# Veil privacy model

This page explains what Veil keeps private, who can decrypt it, and where it stops protecting you. Veil runs on BNB Smart Chain Testnet with Zama's confidential protocol (fully homomorphic encryption, FHE).

## Words in the app and in this document

The app uses plain words. This document uses the protocol terms.

| In the app | Here |
| --- | --- |
| Private balance | Confidential balance (cUSDC) |
| Add money / Withdraw | Shield / unshield |
| Spending rule | Policy |
| Needs your OK above | Approval threshold |
| Show amount | Decrypt |
| Auto-pay | Agent |
| Share proof | Selective disclosure (an audit grant for one payment or one policy) |

After you connect and sign once, the app decrypts your own balance, recent amounts and limits so they show without extra taps. This uses the same permit as a manual decrypt. The values stay in memory for the browser session and are cleared when you disconnect or switch wallet.

## Optional email and Google sign-in

When `NEXT_PUBLIC_PRIVY_APP_ID` is set, the sign-in sheet also offers "Continue with Google or email". That creates an embedded wallet hosted by Privy. The trade-off:

- Privy knows which email or Google account owns that wallet address, so the wallet is no longer anonymous to Privy.
- Whoever can recover that email or Google account can recover the wallet.
- Your balance and amounts are still private onchain. Nothing here changes what other people can see.
- Embedded-wallet signing is silent (no extra confirmation window), because the app asks you first with its own buttons.

Connecting your own wallet keeps your identity out of it: nothing links it to an email or a Google account. That is the most private path. Google and email sign-in is the easier one.

## Roles

| Role | Who | Power |
| --- | --- | --- |
| Owner | The employer's wallet | Creates policies, sets limits, funds payroll, approves held payments, grants audits, pauses |
| Agent | An address the owner approves | Submits encrypted payouts inside the owner's policies. Nothing else |
| Recipient | A wallet on a policy's recipient list | Receives cUSDC. Reads their own balance through the token |
| Auditor | An address the owner chooses | Decrypts only the handles the owner grants |
| Observer | Anyone | Reads public chain data |

## What is encrypted

All of these are `euint64` ciphertexts stored in the contract:

- Daily limit, weekly limit and approval threshold of each policy
- Spend so far in the current day and week
- The amount of each payout that was sent, and the amount held for approval

The contract works on these values without decrypting them: it subtracts spend from limits, compares an amount with what is left, and selects between "pay" and "pay zero".

## What is public

- Owner, agent and recipient addresses
- Policy names and groups (employees, contractors, agents, other)
- That a payout was submitted, under which policy, to whom, and when
- Which addresses are on a policy's recipient list, and who the owner's agents are
- Whether payouts are paused

## Who can decrypt what

Access to each ciphertext is controlled by Zama's access control list (ACL). Veil grants:

| Ciphertext | Owner | Agent | Recipient | Auditor |
| --- | --- | --- | --- | --- |
| Policy limits, threshold, spend | Yes | No | No | Only if granted |
| Payout sent and held amounts | Yes | No | No (they see their cUSDC balance) | Only if granted |

Decryption happens off chain. The owner's wallet signs a decryption permit, and Zama's key management service returns the plaintext for the handles the ACL allows. The browser keeps plaintext in memory only, so a page reload hides everything again.

## Why refused payments do not revert

A normal contract reverts when a payment is too large. A revert is public, so it would tell every observer that the payment hit a limit, which leaks the limit. Veil instead settles zero when a payment does not fit, so a refused payment looks the same as a paid one from outside.

## Public handles (optional, off the blockchain)

A handle such as `@beno` is a convenience pointer from a name to a wallet address. It lives in Veil's own directory (the same Upstash or Vercel KV store used for contact backups), not onchain.

- **Never onchain.** A handle is not written to a contract, an event or a transaction. Payments still name only the wallet address. Nothing about handles appears in `VeilPayroll` or in calldata.
- **What the server stores.** The handle, the wallet address, the time it was claimed, and the signed message that proves the wallet asked for it. No phone number, no email.
- **How a claim works.** Your wallet signs a plain message ("Veil handle claim, handle, address, timestamp, chainId"). The server checks the signature, that the time is fresh and the chain is right, and that the request is newer than your last one. One handle per address and one address per handle. A new claim releases your old handle. Releasing needs a fresh signature.
- **Who can look it up.** Anyone who knows a handle can ask the directory for its address, one handle at a time, with a per-IP rate limit. There is no list and no search across all handles. Honest limit: this is the same trust as any username service, so a handle links a name you chose to your wallet address for anyone who knows the name.
- **Reserved words** such as admin, veil and support cannot be claimed.
- **Private handles.** You can keep a handle only on your devices and in your encrypted backup. It is never sent to the directory.
- **Paying a handle.** Veil resolves `@beno` to an address and shows it. You review and sign the payment as usual. A payment request link may carry a handle for display, but the money always goes to the address in the link, and the app warns if the handle belongs to a different wallet.

## Connecting a wallet

Veil has no accounts of its own. Whichever wallet you sign in with signs everything, including decryption permits, so the only party who can decrypt is whoever controls that wallet. With your own wallet that is only you. With Google or email, it is you, plus whoever can recover that Google or email account, plus the wallet provider (Privy).

- **Browser wallets** talk to Veil directly. No third party is involved.
- **WalletConnect** (phones) relays end-to-end encrypted messages between Veil and your wallet app. The relay can see connection metadata such as timing and IP address, but not your keys or what you sign.
- **Social login and embedded wallets** are optional (see above). A provider that holds or can recover the wallet can also sign a decryption permit, and it can tie an email or Google identity to your payroll activity. Use your own wallet if that matters to you.

## Honest limits

1. **Recipients are public.** Anyone can see who was paid, how often, and when. Only the amounts are hidden. Hiding recipients needs stealth addresses, which are on the roadmap.
2. **Colluding agent and recipient.** An agent can choose the amount it submits. If a recipient helps, they can watch their own balance after each payout and learn whether that amount was paid. Over many probes this narrows down the limits. Access control on ciphertexts cannot hide a payout from the person who receives it. Mitigation: short recipient lists and trusted agents.
3. **Timing and size of activity.** The number of payouts and their timing are public. Gas use is similar for every payout.
4. **Audit grants are permanent.** The ACL cannot revoke access. A grant covers the ciphertext handles that exist when you grant it. When a limit or spend changes, a new handle is created that earlier grants do not cover.
5. **Trust in Zama's protocol.** Confidentiality depends on Zama's threshold key management and coprocessor. Veil inherits their assumptions.
6. **Testnet and unaudited.** The contract has been reviewed with automated tools and tested, but has not had an independent audit.
7. **cUSDC is a test token.** `cUSDCMock` and `USDCMock` are Zama's testnet mocks.

## Windows and approvals

- Daily and weekly limits use fixed UTC windows: the day number is `timestamp / 1 day` and the week number is `timestamp / 7 days`. Spend resets when the window changes.
- If the owner lowers a limit below what was already spent, the remaining allowance is clamped to zero instead of wrapping around.
- A payment above the threshold is held. When the owner approves, limits are checked again at that moment.
- A payment settles all or nothing. It never pays part of an amount.


## Shared proofs

Sharing a payment gives the chosen wallet permission to decrypt that payment's amount through the contract's access list, and the contract emits `AuditGranted(owner, auditor, id, isPayment)`. The event, the payment number and both wallet addresses are public. The amount is not. Veil's optional index (`/api/proofs`) only repeats those public events, one wallet at a time, after checking the transaction itself. A proof link carries only the payment number. A stranger who opens it sees the public parts of the payment and cannot read the amount. A share cannot be undone.
