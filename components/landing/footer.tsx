"use client";
import Link from "next/link";
import { Instagram, Mail, Send } from "lucide-react";
import { Logo } from "@/components/logo";
import { useSite } from "@/lib/site-client";

const XMark = () => (
  <svg viewBox="0 0 24 24" aria-hidden className="size-[18px] fill-current"><path d="M17.53 3h3.06l-6.68 7.63L21.8 21h-6.16l-4.83-6.3L5.28 21H2.22l7.14-8.15L2 3h6.32l4.36 5.77L17.53 3Zm-1.07 16.2h1.7L7.42 4.7H5.6l10.86 14.5Z" /></svg>
);

type Item = { label: string; href: string; external?: boolean };

/** The bottom of the landing page: a few calm link groups, the copyright line and social links. */
export function SiteFooter() {
  const SITE = useSite();
  const groups: { title: string; items: Item[] }[] = [
    { title: "Company", items: [{ label: "About", href: "/#how" }, ...(SITE.email ? [{ label: "Contact", href: `mailto:${SITE.email}`, external: true }] : [])] },
    { title: "Legal", items: [{ label: "Terms", href: "/terms" }, { label: "Privacy", href: "/privacy" }] },
    ...(SITE.email ? [{ title: "Support", items: [{ label: "Email support", href: `mailto:${SITE.email}`, external: true }] }] : []),
  ];
  const socials = [
    SITE.x && { label: "Veil on X", href: SITE.x, icon: <XMark /> },
    SITE.telegram && { label: "Veil on Telegram", href: SITE.telegram, icon: <Send className="size-[18px]" strokeWidth={1.7} /> },
    SITE.instagram && { label: "Veil on Instagram", href: SITE.instagram, icon: <Instagram className="size-[18px]" strokeWidth={1.7} /> },
    SITE.email && { label: "Email Veil", href: `mailto:${SITE.email}`, icon: <Mail className="size-[18px]" strokeWidth={1.7} /> },
  ].filter((s): s is { label: string; href: string; icon: React.ReactElement } => !!s);

  return (
    <footer className="relative mt-4 overflow-hidden rounded-t-[2rem] border-x border-t border-border bg-gradient-to-br from-card via-card to-primary/[0.08] px-6 py-10 md:px-10 md:py-12">
      <span aria-hidden className="pointer-events-none absolute -bottom-24 -right-16 size-72 rounded-full bg-primary/15 blur-3xl" />
      <div className="relative grid gap-10 md:grid-cols-[1.3fr_repeat(3,1fr)]">
        <div className="max-w-xs">
          <Link href="/" aria-label="Veil home"><Logo /></Link>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">Private payments on BNB Chain. Only you see your balance and amounts.</p>
        </div>
        {groups.map((g) => (
          <nav key={g.title} aria-label={g.title}>
            <h2 className="text-sm font-semibold">{g.title}</h2>
            <ul className="mt-4 space-y-3">
              {g.items.map((i) => (
                <li key={i.label}>
                  {i.external
                    ? <a href={i.href} className="text-[15px] text-muted-foreground transition hover:text-foreground">{i.label}</a>
                    : <Link href={i.href} className="text-[15px] text-muted-foreground transition hover:text-foreground">{i.label}</Link>}
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>

      <div className="relative mt-10 flex flex-col gap-5 border-t border-border pt-6 md:flex-row md:items-center md:justify-between">
        <div className="space-y-1 text-sm text-muted-foreground">
          <p>© {new Date().getFullYear()} Veil. All rights reserved.</p>
          <p className="text-xs">Testnet demo. Test money only. Not financial advice.</p>
        </div>
        {socials.length > 0 && (
          <ul className="flex gap-3">
            {socials.map((s) => (
              <li key={s.label}>
                <a href={s.href} aria-label={s.label} target={s.href.startsWith("mailto:") ? undefined : "_blank"} rel="noopener noreferrer"
                  className="grid size-11 place-items-center rounded-full border border-border bg-background/40 text-muted-foreground transition hover:border-primary/50 hover:text-foreground active:scale-95">
                  {s.icon}
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </footer>
  );
}
