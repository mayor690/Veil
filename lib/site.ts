/**
 * Where people can reach the team. Set these in the environment and the footer shows the matching links. Anything left
 * empty is simply not shown, so nothing points at a made-up address.
 */
const clean = (v?: string) => (v ?? "").trim();
export const SITE = {
  name: "Veil",
  email: clean(process.env.NEXT_PUBLIC_SUPPORT_EMAIL),
  x: clean(process.env.NEXT_PUBLIC_X_URL),
  telegram: clean(process.env.NEXT_PUBLIC_TELEGRAM_URL),
  instagram: clean(process.env.NEXT_PUBLIC_INSTAGRAM_URL),
} as const;
