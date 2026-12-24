import { ACTIVE_NETWORK as net } from "./chains";
import { deviceName, logSecurity } from "@/lib/veil/security-log";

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
  if (activeProvider) return activeProvider;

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

// ---------------------------------------------------------------- wallet discovery (EIP-6963)
export type WalletSource =
  | { kind: "injected"; id: string; name: string; icon?: string; provider: Eth }
  | { kind: "walletconnect"; id: "walletconnect"; name: string };

type Announce = CustomEvent<{ info: { uuid: string; name: string; icon?: string; rdns?: string }; provider: Eth }>;
const announced = new Map<string, Extract<WalletSource, { kind: "injected" }>>();
const registryListeners = new Set<() => void>();
let registrySnapshot: Extract<WalletSource, { kind: "injected" }>[] = [];
let discovering = false;

const flagName = (p: Eth) =>
  p.isRabby ? "Rabby" : p.isCoinbaseWallet ? "Coinbase Wallet" : p.isTrust ? "Trust Wallet" : p.isOkxWallet ? "OKX Wallet" : p.isBraveWallet ? "Brave Wallet" : p.isMetaMask ? "MetaMask" : "Browser wallet";

function rebuildRegistry() {
  const list = [...announced.values()];
  const known = new Set(list.map((w) => w.provider));
  for (const p of listProviders()) if (!known.has(p)) list.push({ kind: "injected", id: `legacy:${flagName(p)}`, name: flagName(p), provider: p });
  registrySnapshot = list;
  registryListeners.forEach((l) => l());
}

/** Ask every installed wallet to announce itself, so the user can pick one instead of us guessing. */
export function discoverWallets() {
  if (typeof window === "undefined" || discovering) return;
  discovering = true;
  window.addEventListener("eip6963:announceProvider", ((e: Announce) => {
    const { info, provider } = e.detail ?? {};
    if (!info?.uuid || typeof provider?.request !== "function") return;
    announced.set(info.rdns ?? info.uuid, { kind: "injected", id: info.rdns ?? info.uuid, name: info.name, icon: info.icon, provider });
    rebuildRegistry();
  }) as EventListener);
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  rebuildRegistry();
}
export const subscribeWallets = (l: () => void) => { registryListeners.add(l); return () => { registryListeners.delete(l); }; };
export const getWalletsSnapshot = () => registrySnapshot;

// ---------------------------------------------------------------- WalletConnect
export const WALLETCONNECT_PROJECT_ID = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID?.trim() ?? "";
export const walletConnectEnabled = WALLETCONNECT_PROJECT_ID.length > 0;
const LAST_KEY = "veil:wallet";
type WcProvider = Eth & { connect: () => Promise<void>; disconnect: () => Promise<void>; accounts: string[]; session?: unknown };
let wc: Promise<WcProvider> | undefined;

function getWalletConnect(): Promise<WcProvider> {
  // Loaded on first use only: the library is large and most people use a browser wallet.
  wc ??= import("@walletconnect/ethereum-provider").then(async ({ EthereumProvider }) => {
    const origin = window.location.origin;
    return (await EthereumProvider.init({
      projectId: WALLETCONNECT_PROJECT_ID,
      optionalChains: [net.id],
      rpcMap: { [net.id]: net.rpc[0] },
      showQrModal: true,
      metadata: { name: "Veil", description: "Confidential payroll on BNB Chain", url: origin, icons: [`${origin}/icon.svg`] },
      qrModalOptions: { themeMode: "dark" },
    })) as unknown as WcProvider;
  });
  wc.catch(() => { wc = undefined; });
  return wc;
}

const remember = (id: string) => { try { localStorage.setItem(LAST_KEY, id); } catch { /* storage blocked */ } };
const forget = () => { try { localStorage.removeItem(LAST_KEY); } catch { /* storage blocked */ } };
const lastWallet = () => { try { return localStorage.getItem(LAST_KEY) ?? ""; } catch { return ""; } };
export const hasRememberedWallet = () => lastWallet() !== "";
export const rememberedWalletId = lastWallet;

/** Use a provider that is not a browser extension, such as the email or Google sign-in wallet. */
export function setActiveProvider(eth: Eth, id: string) {
  activeProvider = eth;
  remember(id);
}

let signOutHook: (() => void) | undefined;
/** Called when the person disconnects, so a hosted sign-in session can end too. */
export const setSignOutHook = (fn?: () => void) => { signOutHook = fn; };

/** Connect with the wallet the user picked. Returns the account. */
export async function connectWith(source: WalletSource): Promise<string> {
  let eth: Eth;
  let address: string | undefined;
  try {
    if (source.kind === "walletconnect") {
      const p = await getWalletConnect();
      if (!p.session) await p.connect(); // opens the QR code, or the wallet list on a phone
      address = p.accounts?.[0];
      eth = p;
    } else {
      eth = source.provider;
      [address] = (await eth.request({ method: "eth_requestAccounts" })) as string[];
    }
  } catch (e) {
    if (code(e) === 4001 || /reject|declin|cancel|closed/i.test((e as Error)?.message ?? "")) throw new Error("Request declined in your wallet.");
    throw new Error("Could not connect. Open your wallet and try again.");
  }
  if (!address) throw new Error("Your wallet returned no account.");
  activeProvider = eth;
  remember(source.id);
  logSecurity("sign-in", `${source.name} · ${deviceName()}`);
  try { await switchToActiveNetwork(eth); } catch { /* connected on another network: the UI shows a switch prompt */ }
  return address;
}

/** On page load: bring back the wallet the user last connected, without prompting. */
export async function restoreWallet(): Promise<string | undefined> {
  const last = lastWallet();
  if (!last || typeof window === "undefined") return undefined;
  try {
    if (last === "walletconnect") {
      if (!walletConnectEnabled) return undefined;
      const p = await getWalletConnect();
      if (!p.session || !p.accounts?.[0]) return undefined;
      activeProvider = p;
      return p.accounts[0];
    }
    discoverWallets();
    await new Promise((r) => setTimeout(r, 250)); // wallets announce a moment after load
    const src = registrySnapshot.find((w) => w.id === last);
    if (!src) return undefined;
    const [account] = (await src.provider.request({ method: "eth_accounts" })) as string[];
    if (!account) return undefined;
    activeProvider = src.provider;
    return account;
  } catch {
    return undefined;
  }
}

/** Sign out of this browser: end any WalletConnect session and forget the wallet. */
export async function disconnectWallet() {
  const wasHosted = lastWallet() === "privy";
  const p = activeProvider as Partial<WcProvider> | undefined;
  clearActiveProvider();
  forget();
  try { if (p && typeof p.disconnect === "function") await p.disconnect(); } catch { /* already closed */ }
  if (wasHosted) signOutHook?.();
}

export const openInWalletLinks = (href: string) => [
  { name: "MetaMask", url: `https://metamask.app.link/dapp/${href.replace(/^https?:\/\//, "")}` },
  { name: "Trust Wallet", url: `https://link.trustwallet.com/open_url?coin_id=20000714&url=${encodeURIComponent(href)}` },
  { name: "Coinbase Wallet", url: `https://go.cb-w.com/dapp?cb_url=${encodeURIComponent(href)}` },
];

export function isMobile(): boolean {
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
