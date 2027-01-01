/**
 * What the app should show. One pure rule, so it can be checked on its own and nothing else gets to decide:
 *  - a connected wallet is never `demo` or `guest`. It is `loading`, `live`, or a named problem;
 *  - sample data (`demo`) needs someone to have chosen it, and only without a wallet;
 *  - no wallet and no choice is `guest`, which the app answers by showing the sign-in welcome.
 */
export type AppMode = "loading" | "guest" | "demo" | "live" | "network" | "unreachable" | "no-contract";

export type ModeInput = {
  /** The app has read what it saved on this device, and any saved wallet has finished coming back. */
  settled: boolean;
  /** A real wallet (0x address) is connected. */
  connected: boolean;
  hasContract: boolean;
  /** The network never answered after waiting. */
  unreachable: boolean;
  onNetwork: boolean;
  /** Someone chose to look around with sample data. */
  demoChosen: boolean;
};

export function appMode(i: ModeInput): AppMode {
  if (!i.settled) return "loading";
  if (i.connected) return !i.hasContract ? "no-contract" : i.unreachable ? "unreachable" : !i.onNetwork ? "network" : "live";
  return i.demoChosen ? "demo" : "guest";
}
