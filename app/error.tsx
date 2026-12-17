"use client";
import { button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
      <h1 className="text-3xl font-medium">Something went wrong</h1>
      <p className="mt-3 text-sm text-muted-foreground">Nothing was sent or changed. Try again, and if it keeps happening, reload the page.</p>
      <button className={button("primary", "mt-8")} onClick={reset}>Try again</button>
    </main>
  );
}
