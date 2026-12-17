import type { LucideIcon } from "lucide-react";

export const Page = ({ children }: { children: React.ReactNode }) => <main className="mx-auto max-w-6xl p-5 md:p-10">{children}</main>;

export function PageHeader({ title, note, children }: { title: string; note: string; children?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="text-3xl font-medium">{title}</h1><p className="mt-2 text-sm text-muted-foreground">{note}</p></div>
      {children}
    </div>
  );
}
export function EmptyState({ icon: Icon, title, note, children }: { icon: LucideIcon; title: string; note: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-border px-6 py-20 text-center">
      <Icon className="size-8 text-primary" strokeWidth={1.5} />
      <h2 className="mt-5 text-lg font-medium">{title}</h2>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">{note}</p>
      {children && <div className="mt-6">{children}</div>}
    </div>
  );
}
export const PageSkeleton = () => (
  <Page><div className="animate-pulse" role="status" aria-label="Loading">
    <div className="h-9 w-40 rounded-lg bg-card" /><div className="mt-3 h-4 w-64 rounded bg-card" />
    <div className="mt-8 h-48 rounded-2xl bg-card" /><div className="mt-6 h-72 rounded-2xl bg-card" />
  </div></Page>
);
