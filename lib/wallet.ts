import { ACTIVE_NETWORK as net } from "./chains";

type Request = (a: { method: string; params?: unknown[] }) => Promise<unknown>;

export type Eth = {
  request: Request;
  on?: (event: string, fn: (...args: never[]) => void) => void;
  removeListener?: (event: string, fn: (...args: never[]) => void) => void;
  isMetaMask?: boolean;
  isCoinbaseWallet?: boolean;
  isRabby?: boolean;
  isBraveWallet?: boolean;
  isTrust?: boolean;
  isOkxWallet?: boolean;
  providers?: Eth[];
};

declare global {
  interface Window {
    ethereum?: Eth;
    okxwallet?: { ethereum?: Eth };
    rabby?: Eth;
  }
}

/** Provider the user actually connected with — keep using it for txs. */
let activeProvider: Eth | undefined;

export function listProviders(): Eth[] {
  if (typeof window === "undefined") return [];
  const out: Eth[] = [];
  const seen = new Set<Eth>();

  const add = (p?: Eth | null) => {
    if (!p || typeof p.request !== "function" || seen.has(p)) return;
    seen.add(p);
    out.push(p);
  };

  const eth = window.ethereum;
  if (eth?.providers?.length) eth.providers.forEach(add);
  else add(eth);

  add(window.okxwallet?.ethereum);
  add(window.rabby);

  return out;
}

function pickProvider(): Eth | undefined {
  if (activeProvider && listProviders().includes(activeProvider)) return activeProvider;

  const all = listProviders();
  if (all.length === 0) return undefined;
  if (all.length === 1) return all[0];
  // Prefer the page's primary injected provider (stable for txs)
  if (window.ethereum && !window.ethereum.providers?.length) return window.ethereum;
  return (
    all.find((p) => p.isMetaMask && !p.isBraveWallet) ||
    all.find((p) => p.isRabby) ||
    all.find((p) => p.isCoinbaseWallet) ||
    all.find((p) => p.isOkxWallet) ||
    all.find((p) => p.isTrust) ||
    all[0]
  );
}

/** Active injected provider (or undefined). */
export const getEth = (): Eth | undefined => pickProvider();

export function clearActiveProvider() {
  activeProvider = undefined;
}

const code = (e: unknown) => (e as { code?: number } | null)?.code;

export async function switchToActiveNetwork(eth: Eth): Promise<void> {
  try {
    await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: net.hex }] });
  } catch (e) {
    if (code(e) !== 4902) throw e;
    await eth.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: net.hex,
          chainName: net.name,
          nativeCurrency: net.currency,
          rpcUrls: net.rpc,
          blockExplorerUrls: [net.explorer],
        },
      ],
    });
  }
}

function isMobile(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

/** Wait briefly for late-injected wallets (common on mobile). */
async function waitForProvider(ms = 600): Promise<Eth | undefined> {
  const first = pickProvider();
  if (first) return first;
  if (typeof window === "undefined") return undefined;
  return new Promise((resolve) => {
    const done = (p?: Eth) => {
      window.removeEventListener("ethereum#initialized", onInit);
      resolve(p ?? pickProvider());
    };
    const onInit = () => done(pickProvider());
    window.addEventListener("ethereum#initialized", onInit, { once: true });
    setTimeout(() => done(pickProvider()), ms);
  });
}

export async function connectWallet(): Promise<string> {
  const eth = (await waitForProvider()) ?? pickProvider();
  if (!eth) {
    if (isMobile()) {
      throw new Error(
        "No wallet in this browser. Open Veil inside MetaMask, Trust, or Rabby’s in-app browser, or install a wallet extension on desktop.",
      );
    }
    throw new Error("No wallet found. Install MetaMask, Rabby, or Coinbase Wallet and try again.");
  }

  let address: string | undefined;
  try {
    [address] = (await eth.request({ method: "eth_requestAccounts" })) as string[];
  } catch (e) {
    if (code(e) === 4001) throw new Error("Request declined in your wallet.");
    throw new Error("Could not connect. Open your wallet and try again.");
  }

  if (!address) throw new Error("Your wallet returned no account.");

  // Stick to this provider for all later txs / reads
  activeProvider = eth;

  try {
    await switchToActiveNetwork(eth);
  } catch {
    // Connected on another network — UI shows switch prompt
  }

  return address;
}

export async function getExistingAccounts(): Promise<string[]> {
  const eth = pickProvider();
  if (!eth) return [];
  try {
    return ((await eth.request({ method: "eth_accounts" })) as string[]) ?? [];
  } catch {
    return [];
  }
}

export async function getChainId(): Promise<number | null> {
  const eth = pickProvider();
  if (!eth) return null;
  try {
    return Number.parseInt((await eth.request({ method: "eth_chainId" })) as string, 16);
  } catch {
    return null;
  }
}

export async function getNativeBalance(address: string): Promise<string | null> {
  const eth = pickProvider();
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
