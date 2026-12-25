/** Whether Google and email sign-in is turned on. Safe to read in server components (no "use client"). */
export const privyEnabled = Boolean(process.env.NEXT_PUBLIC_PRIVY_APP_ID?.trim());
