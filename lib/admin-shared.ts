import { ACTIVE_NETWORK } from "@/lib/chains";

/** Shared by the admin page and the server so the signed text always matches. */
export const adminMessage = (address: string, ts: number, chainId: number) =>
  `Veil admin sign-in\nOpen the owner panel on ${ACTIVE_NETWORK.name}.\naddress: ${address}\ntimestamp: ${ts}\nchainId: ${chainId}`;

/** Switches an owner can flip without redeploying. Each one can only turn a feature OFF on top of its normal settings. */
export const FLAGS = [
  { id: "sponsorship", label: "Network fee sponsorship", note: "Stops all free network fees and free test BNB top-ups." },
  { id: "transak", label: "Buy with card or bank (Transak)", note: "Hides the buy option in Add money." },
  { id: "daya", label: "Bank transfers (Daya)", note: "Hides cash out to a Nigerian bank and naira top-ups." },
  { id: "keeper", label: "Automatic payments", note: "Stops the Auto Pay Agent from running any schedule. Owners can still pay by hand." },
  { id: "handles", label: "New @username claims", note: "Stops new claims and releases. Looking up a username keeps working." },
] as const;
export type FlagId = (typeof FLAGS)[number]["id"];
export type Flags = Partial<Record<FlagId, boolean>>; // true means switched off
