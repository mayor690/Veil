"use client";
import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Bottom sheet on phones (~3/4 screen, scrollable body), side panel on desktop.
 * Content-sized up to max-height so short sheets stay short; long forms scroll inside.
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
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      aria-labelledby="sheet-heading"
      className={cn(
        // Mobile: bottom sheet, content height capped around three-quarters of the viewport
        "sheet fixed inset-x-0 bottom-0 top-auto z-50 m-0 flex w-full max-w-none flex-col overflow-hidden rounded-t-[32px] border-t border-border shadow-[var(--shadow-pop)] bg-card text-foreground",
        "h-auto max-h-[74dvh]",
        "backdrop:bg-[var(--scrim)] backdrop:backdrop-blur-sm",
        // Desktop: right-side panel
        "md:inset-y-0 md:left-auto md:right-0 md:h-dvh md:max-h-none md:max-w-[460px] md:rounded-none md:border-l md:border-t-0",
        className,
      )}
    >
      <div
        className="flex min-h-0 max-h-[74dvh] w-full flex-col md:max-h-none md:h-full"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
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
            className="group relative -mr-2 grid size-10 shrink-0 place-items-center rounded-full border border-border-strong/70 bg-muted/50 text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-90"
          >
            {/* A soft ring that pulses twice when a sheet opens, so it is clear where to close it, then it is gone. */}
            <span aria-hidden className="pointer-events-none absolute inset-0 rounded-full border-2 border-primary/60 opacity-0 motion-reduce:hidden animate-[sheet-ring_1.5s_ease-out_0.35s_2_both]" />
            <X className="size-4 transition-transform group-hover:rotate-90" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-4 [-webkit-overflow-scrolling:touch]">
          {children}
        </div>

        {footer && (
          <footer className="pb-safe shrink-0 border-t border-border bg-card px-6 pt-4">
            {footer}
          </footer>
        )}
      </div>
    </dialog>
  );
}
