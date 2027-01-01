/** One numbered part of a send form, so a page reads top to bottom: who, how much, check and send. */
export function Step({ n, title, aside, children }: { n: number; title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-label={title}>
      <header className="mb-3 flex items-center gap-2.5">
        <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/12 text-xs font-medium text-primary">{n}</span>
        <h3 className="text-sm font-medium">{title}</h3>
        {aside && <span className="ml-auto">{aside}</span>}
      </header>
      {children}
    </section>
  );
}
