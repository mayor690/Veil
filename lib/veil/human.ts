"use client";

/**
 * Get a Cloudflare Turnstile token. It is invisible for most people and shows a small check only if the visitor looks
 * automated. Gives up after a minute and returns nothing, in which case the app just carries on and the person pays the fee.
 */
type Turnstile = { render: (el: HTMLElement, o: Record<string, unknown>) => string; remove: (id: string) => void };
declare global { interface Window { turnstile?: Turnstile } }

let problem: string | undefined;
/** Why the last check did not finish, in the words Cloudflare gives, or undefined if it did. */
export const humanProblem = () => problem;

let loading: Promise<void> | undefined;
const load = () => (loading ??= new Promise<void>((resolve, reject) => {
  if (window.turnstile) return resolve();
  const s = document.createElement("script");
  s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
  s.async = true;
  s.onload = () => resolve();
  s.onerror = () => { loading = undefined; reject(new Error("The check couldn’t load.")); };
  document.head.appendChild(s);
}));

export async function humanToken(siteKey: string): Promise<string | undefined> {
  problem = undefined;
  try { await load(); } catch { problem = "load"; return undefined; }
  const ts = window.turnstile;
  if (!ts) { problem = "load"; return undefined; }
  const host = document.createElement("div");
  host.setAttribute("aria-live", "polite");
  host.style.cssText = "position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:100";
  document.body.appendChild(host);
  return new Promise<string | undefined>((resolve) => {
    let widget: string | undefined;
    const done = (token?: string, why?: string) => { if (!token) problem = why ?? "error"; window.clearTimeout(timer); try { if (widget) ts.remove(widget); } catch { /* already gone */ } host.remove(); resolve(token); };
    const timer = window.setTimeout(() => done(undefined, "timeout"), 60_000);
    widget = ts.render(host, { sitekey: siteKey, appearance: "interaction-only", callback: (t: string) => done(t), "error-callback": (code: unknown) => { done(undefined, String(code ?? "error")); return true; }, "timeout-callback": () => done(undefined, "timeout") });
  });
}
