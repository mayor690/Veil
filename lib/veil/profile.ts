"use client";
import { createLocalStore } from "@/lib/local-store";

/** A display name for this wallet. Stored in this browser only, never onchain. */
const store = createLocalStore<{ name: string }>("veil:profile", { name: "" });
export const useProfile = (address?: string) => store.useStoreValue(address);
