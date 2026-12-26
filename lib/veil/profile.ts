"use client";
import { useCallback } from "react";
import { createLocalStore } from "@/lib/local-store";
import { touchBook } from "@/lib/veil/book-meta";

/**
 * Your profile on this device: a display name, and an optional handle.
 * It lives in this browser and in your encrypted contacts backup. It is never put onchain.
 * `handlePublic` means the handle is also listed in Veil's public directory (see lib/veil/handle-client.ts).
 */
export type Profile = { name: string; handle?: string; handlePublic?: boolean };
const store = createLocalStore<Profile>("veil:profile", { name: "" });
export const profileStore = { get: store.get, set: store.set };

export function useProfile(address?: string) {
  const [profile, update] = store.useStoreValue(address);
  const set = useCallback((fn: (v: Profile) => Profile) => { update(fn); touchBook(address); }, [update, address]);
  return [profile, set] as const;
}

/** The name Veil shows for you everywhere: your @username. Empty until you pick one. */
export function usernameOf(profile: { handle?: string }): string {
  return profile.handle ? `@${profile.handle}` : "";
}
