"use client";
import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Bottom sheet on phones (~half screen, scrollable body), side panel on desktop.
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
        // Mobile: bottom sheet, content height capped at ~half viewport
        "sheet fixed inset-x-0 bottom-0 top-auto z-50 m-0 flex w-full max-w-none flex-col overflow-hidden rounded-t-[28px] border-t border-border-strong bg-card text-foreground",
        "h-auto max-h-[50dvh]",
        "backdrop:bg-black/65 backdrop:backdrop-blur-sm",
        // Desktop: right-side panel
        "md:inset-y-0 md:left-auto md:right-0 md:h-dvh md:max-h-none md:max-w-[460px] md:rounded-none md:border-l md:border-t-0",
        className,
      )}
    >
      {/* stopPropagation so taps on controls never hit the dialog surface */}
      <div
        className="flex min-h-0 max-h-[50dvh] w-full flex-col md:max-h-none md:h-full"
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
            className="-mr-2 grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" />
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
