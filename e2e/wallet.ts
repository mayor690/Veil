import { pbkdf2Sync, randomBytes } from "node:crypto";
import type { Page } from "@playwright/test";

export const ADDRESS = "0x1111111111111111111111111111111111111111";

type Options = {
  /** Make chain and balance questions take this long to answer (ms). */
  delay?: number;
  /** A wallet that is not answering yet. Flip `window.__walletUp = true` in the page to wake it. */
  asleep?: boolean;
  /** Act as if this wallet was connected here before, as when the installed app is reopened. */
  remembered?: boolean;
  /** Saved Auto-pay runs to start with, as they would sit in this browser. */
  runs?: unknown[];
  /** Any other saved items to start with, as localStorage keys and JSON values. */
  storage?: Record<string, unknown>;
  /** Lock the app with this PIN, the way Settings does, so the unlock screen shows on open. */
  pin?: string;
};

/** The lock settings for a PIN, in the form the app saves them. */
export function lockFor(pin: string, len: 4 | 6 = 6) {
  const salt = randomBytes(16);
  const iter = 1000;
  return { enabled: true, salt: salt.toString("base64"), hash: pbkdf2Sync(pin, salt, iter, 32, "sha256").toString("base64"), iter, len, timeoutMin: 1 };
}

/** Puts a stand-in wallet in the page, the way a browser wallet announces itself. It never signs or sends anything real. */
export async function stubWallet(page: Page, { delay = 0, asleep = false, remembered = false, runs, pin, storage }: Options = {}) {
  await page.addInitScript(({ address, delay, asleep, remembered, runs, lock, storage }) => {
    const w = window as unknown as Record<string, unknown>;
    w.__walletUp = !asleep;
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const provider = {
      isMetaMask: false,
      async request({ method }: { method: string }) {
        if (method === "eth_chainId" || method === "eth_getBalance") {
          await sleep(delay);
          if (!w.__walletUp) { await sleep(60_000); throw new Error("not ready"); }
          return method === "eth_chainId" ? "0x61" : "0x0";
        }
        if (method === "eth_accounts" || method === "eth_requestAccounts") return [address];
        if (method === "wallet_switchEthereumChain" || method === "wallet_addEthereumChain") return null;
        if (method === "personal_sign" || method === "eth_signTypedData_v4") return "0x" + "11".repeat(65);
        throw new Error(`unsupported in the stand-in wallet: ${method}`);
      },
      on() {}, removeListener() {},
    };
    window.addEventListener("eip6963:requestProvider", () => {
      window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid: "test-wallet", name: "Test wallet", rdns: "test.veil.wallet", icon: "" }, provider }) }));
    });
    if (lock) { try { localStorage.setItem("veil:lock", JSON.stringify(lock)); } catch { /* storage blocked */ } }
    if (storage) { for (const [k, v] of Object.entries(storage)) { try { if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage blocked */ } } }
    if (runs) { try { localStorage.setItem(`veil:runs:${address}`, JSON.stringify(runs)); } catch { /* storage blocked */ } }
    if (remembered) {
      try {
        localStorage.setItem("veil:wallet", "test.veil.wallet");
        const saved = JSON.parse(localStorage.getItem("veil:v1") ?? "{}");
        localStorage.setItem("veil:v1", JSON.stringify({ policies: [], onboarded: true, demo: false, decisions: {}, ...saved, wallet: address }));
      } catch { /* storage blocked */ }
    }
  }, { address: ADDRESS, delay, asleep, remembered, runs, lock: pin ? lockFor(pin) : undefined, storage });
}
