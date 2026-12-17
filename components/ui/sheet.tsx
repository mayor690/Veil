"use client";
import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A bottom sheet on phones and a side panel on larger screens.
 * Built on <dialog>, so focus is trapped and Escape closes it.
 *
 * Mobile layout notes (iOS Safari especially):
 * - Give the dialog an explicit max-height and flex column so header / body / footer
 *   share space correctly. Without this, flex-1 body can collapse to ~0 height and
 *   form fields disappear while the footer still shows.
 * - Body uses min-h-0 + overflow-y-auto so long forms scroll inside the sheet.
 * - Footer is shrink-0 and sits above the home indicator via pb-safe.
 */
export function Sheet({
  title,
  subtitle,
  onClose,
  children,
  footer,
  className,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!el.open) el.showModal();

    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-labelledby="sheet-heading"
      className={cn(
        "sheet fixed inset-x-0 bottom-0 top-auto m-0 flex w-full max-w-none flex-col overflow-hidden rounded-t-[28px] border-t border-border-strong bg-card text-foreground",
        "h-[min(94dvh,100%)] max-h-[94dvh]",
        "backdrop:bg-black/65 backdrop:backdrop-blur-sm",
        "md:inset-y-0 md:left-auto md:right-0 md:h-dvh md:max-h-none md:max-w-[460px] md:rounded-none md:border-l md:border-t-0",
        className,
      )}
    >
      <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-border-strong md:hidden" aria-hidden />

      <header className="flex shrink-0 items-start justify-between gap-4 px-6 pb-3 pt-4 md:pt-6">
        <div className="min-w-0">
          <h2 id="sheet-heading" className="text-xl font-medium">
            {title}
          </h2>
          {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="-mr-2 grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-4 [-webkit-overflow-scrolling:touch]">
        {children}
      </div>

      {footer && (
        <footer className="pb-safe shrink-0 border-t border-border bg-card/95 px-6 pt-4">
          {footer}
        </footer>
      )}
    </dialog>
  );
}
