"use client";
import { useEffect } from "react";
import { button } from "@/components/ui/button";

const TRANSIENT = /ChunkLoadError|Loading chunk|dynamically imported module|Importing a module script failed|Failed to fetch|Load failed|NetworkError/i;

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => {
    try { localStorage.setItem("veil:last-error", JSON.stringify({ at: Date.now(), name: error?.name, message: String(error?.message ?? "").slice(0, 300) })); } catch { /* storage blocked */ }
    // A page that failed to download its code on a slow connection just needs a fresh start. Do it once, quietly.
    if (TRANSIENT.test(`${error?.name} ${error?.message}`)) {
      try {
        const last = Number(sessionStorage.getItem("veil:auto-reload") ?? 0);
        if (Date.now() - last > 15_000) { sessionStorage.setItem("veil:auto-reload", String(Date.now())); window.location.reload(); }
      } catch { /* sessionStorage blocked */ }
    }
  }, [error]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
      <h1 className="text-3xl font-medium">Something went wrong</h1>
      <p className="mt-3 text-sm text-muted-foreground">Nothing was sent or changed. Try again, and if it keeps happening, reload the page.</p>
      <div className="mt-8 flex gap-3">
        <button className={button("primary")} onClick={reset}>Try again</button>
        <button className={button("secondary")} onClick={() => window.location.reload()}>Reload</button>
      </div>
    </main>
  );
}
