"use client";
import { createLocalStore } from "@/lib/local-store";

/**
 * Spending rules cannot be erased from the chain. "Delete" pauses the rule so it can never be used,
 * then hides it from your list. The list of hidden rule numbers is kept in this browser only.
 */
const store = createLocalStore<number[]>("veil:hidden-rules", []);
export const useHiddenRules = (owner?: string) => store.useStoreValue(owner);
