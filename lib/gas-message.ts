import { ACTIVE_NETWORK } from "@/lib/chains";

/** The exact text a wallet signs to ask for free test gas. Shared by the app and the server so they always match. */
export const gasMessage = (address: string, ts: number, chainId: number) =>
  `Veil gas top-up\nPlease send a little test ${ACTIVE_NETWORK.currency.symbol} for fees.\naddress: ${address}\ntimestamp: ${ts}\nchainId: ${chainId}`;
