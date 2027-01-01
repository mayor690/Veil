"use client";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { LANDING_LINKS } from "./links";

/**
 * A quick rail of the landing page's sections for phones. It stays under the header, follows where you are on the page,
 * and a tap glides straight to that section, so nobody has to scroll the whole page to find something.
 */
export function MobileNav() {
  const [active, setActive] = useState<string>();
  const rail = useRef<HTMLDivElement>(null);
  const chips = useRef(new Map<string, HTMLAnchorElement>());

  // Which section is in view: the one that crosses a line about a third of the way down the screen.
  useEffect(() => {
    const els = LANDING_LINKS.map((l) => document.getElementById(l.id)).filter((e): e is HTMLElement => !!e);
    const seen = new Map<string, number>();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) seen.set(e.target.id, e.isIntersecting ? e.boundingClientRect.top : Number.POSITIVE_INFINITY);
      const on = [...seen.entries()].filter(([, top]) => Number.isFinite(top)).sort((a, b) => Math.abs(a[1]) - Math.abs(b[1]))[0];
      setActive(on?.[0]);
    }, { rootMargin: "-30% 0px -60% 0px", threshold: 0 });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);

  // Keep the highlighted chip in view as you scroll.
  useEffect(() => {
    const chip = active ? chips.current.get(active) : undefined;
    const box = rail.current;
    if (!chip || !box) return;
    box.scrollTo({ left: chip.offsetLeft - (box.clientWidth - chip.clientWidth) / 2, behavior: "smooth" });
  }, [active]);

  return (
    <nav aria-label="Jump to a section" className="sticky top-[calc(4rem+env(safe-area-inset-top))] z-10 -mx-5 md:hidden">
      <div className="relative bg-background/85 backdrop-blur-xl">
        <div ref={rail} className="flex snap-x gap-2 overflow-x-auto px-5 py-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {LANDING_LINKS.map((l) => {
            const on = active === l.id;
            return (
              <a key={l.id} href={`#${l.id}`} ref={(el) => { if (el) chips.current.set(l.id, el); }} aria-current={on ? "true" : undefined}
                className={cn("min-h-9 shrink-0 snap-start whitespace-nowrap rounded-full border px-3.5 py-2 text-xs font-medium transition active:scale-95",
                  on ? "border-primary bg-primary text-primary-foreground shadow-[0_6px_18px_-8px_var(--color-primary)]" : "border-border bg-card/70 text-muted-foreground hover:text-foreground")}>
                {l.label}
              </a>
            );
          })}
        </div>
        <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-5 bg-gradient-to-r from-background to-transparent" />
        <span aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-background to-transparent" />
        <span aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-border/70" />
      </div>
    </nav>
  );
}
