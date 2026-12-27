import type { ComponentType } from "react";

/**
 * Load a code chunk, and try again if the network hiccups. A phone that has just woken up on a slow connection often
 * fails the first request for a chunk, and a failed chunk used to crash the whole screen until you tapped Try again.
 */
export async function retryImport<T>(load: () => Promise<T>, tries = 4): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try { return await load(); } catch (e) { last = e; await new Promise((r) => setTimeout(r, 400 * 2 ** i)); }
  }
  throw last;
}

/** For next/dynamic: retry the chunk, and if it still will not load, render nothing instead of an error screen. */
export const softLoad = <C extends ComponentType<never>>(load: () => Promise<{ default: C }>) => async (): Promise<{ default: C }> => {
  try { return await retryImport(load); }
  catch { return { default: (() => null) as unknown as C }; }
};
