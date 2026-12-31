import { cn } from "@/lib/utils";

/** A soft shimmering placeholder in the shape of what is loading, so the page doesn't jump when data arrives. */
export const Skeleton = ({ className }: { className?: string }) => (
  <span aria-hidden className={cn("veil-skeleton block rounded-lg bg-muted", className)} />
);

/** Rows that look like Recent activity while it loads. */
export function RowsSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <ul role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="flex items-center gap-4 border-t border-border px-5 py-3.5 md:px-6">
          <Skeleton className="size-10 rounded-full" />
          <span className="min-w-0 flex-1 space-y-2"><Skeleton className="h-3.5 w-32" /><Skeleton className="h-3 w-20" /></span>
          <span className="space-y-2"><Skeleton className="ml-auto h-3.5 w-16" /><Skeleton className="ml-auto h-4 w-12 rounded-full" /></span>
        </li>
      ))}
    </ul>
  );
}
