import { ACTIVE_NETWORK as net } from "./chains";

type Request = (a: { method: string; params?: unknown[] }) => Promise<unknown>;
export type Eth = {
  request: Request;
  on?: (event: string, fn: (...args: never[]) => void) => void;
  removeListener?: (event: string, fn: (...args: never[]) => void) => void;
};

export const getEth = (): Eth | undefined =>
  typeof window === "undefined" ? undefined : (window as unknown as { ethereum?: Eth }).ethereum;

const code = (e: unknown) => (e as { code?: number } | null)?.code;

/** Switch to the active network, adding it to the wallet first if it is unknown. */
export async function switchToActiveNetwork(eth: Eth): Promise<void> {
  try {
    await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: net.hex }] });
  } catch (e) {
    if (code(e) !== 4902) throw e;
    await eth.request({
      method: "wallet_addEthereumChain",
      params: [{ chainId: net.hex, chainName: net.name, nativeCurrency: net.currency, rpcUrls: net.rpc, blockExplorerUrls: [net.explorer] }],
    });
  }
}

export async function connectWallet(): Promise<string> {
  const eth = getEth();
  if (!eth) throw new Error("No wallet found. Install a browser wallet and try again.");
  let address: string | undefined;
  try {
    [address] = (await eth.request({ method: "eth_requestAccounts" })) as string[];
  } catch (e) {
    throw new Error(code(e) === 4001 ? "Request declined in your wallet." : "Could not connect. Open your wallet and try again.");
  }
  if (!address) throw new Error("Your wallet returned no account.");
  try {
    await switchToActiveNetwork(eth);
  } catch {
    // Connected, but on another network. The app shows a "Switch network" prompt.
  }
  return address;
}

export async function getChainId(): Promise<number | null> {
  const eth = getEth();
  if (!eth) return null;
  try {
    return Number.parseInt((await eth.request({ method: "eth_chainId" })) as string, 16);
  } catch {
    return null;
  }
}

/** Native balance of the address on the wallet's current network, formatted to 4 decimals. */
export async function getNativeBalance(address: string): Promise<string | null> {
  const eth = getEth();
  if (!eth || !address.startsWith("0x")) return null;
  try {
    const wei = BigInt((await eth.request({ method: "eth_getBalance", params: [address, "latest"] })) as string);
    const base = 10n ** BigInt(net.currency.decimals);
    const frac = ((wei % base) * 10_000n) / base;
    return `${wei / base}.${frac.toString().padStart(4, "0")}`;
  } catch {
    return null;
  }
}

export const shortAddress = (a: string) => (a.startsWith("0x") ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);
export const explorerAddress = (a: string) => `${net.explorer}/address/${a}`;
