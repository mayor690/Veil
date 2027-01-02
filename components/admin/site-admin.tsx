"use client";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Section } from "@/components/settings/parts";
import { Button } from "@/components/ui/button";
import type { SiteLinks } from "@/lib/site-shared";
import { notify } from "@/lib/toast";

const FIELDS: { key: keyof SiteLinks; label: string; placeholder: string; type?: string }[] = [
  { key: "email", label: "Support email", placeholder: "support@yourdomain.com", type: "email" },
  { key: "x", label: "X link", placeholder: "https://x.com/yourname", type: "url" },
  { key: "telegram", label: "Telegram link", placeholder: "https://t.me/yourname", type: "url" },
  { key: "instagram", label: "Instagram link", placeholder: "https://instagram.com/yourname", type: "url" },
];

/** The links shown in the landing page footer. Leave one empty and it is not shown. Saved here, no redeploy needed. */
export function SiteAdmin({ token }: { token: string }) {
  const [form, setForm] = useState<SiteLinks>({ email: "", x: "", telegram: "", instagram: "" });
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    void fetch("/api/site", { cache: "no-store" }).then((r) => (r.ok ? r.json() : undefined)).then((d: SiteLinks | undefined) => { if (alive && d) setForm(d); }).finally(() => { if (alive) setLoaded(true); });
    return () => { alive = false; };
  }, []);

  async function save() {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/site", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(form) });
      const d = (await res.json().catch(() => ({}))) as Partial<SiteLinks> & { error?: string };
      if (!res.ok) throw new Error(d.error ?? "Couldn’t save the links.");
      setForm({ email: d.email ?? "", x: d.x ?? "", telegram: d.telegram ?? "", instagram: d.instagram ?? "" });
      notify({ tone: "success", title: "Footer links saved", body: "The landing page shows them within a minute." });
    } catch (e) { notify({ tone: "error", title: "Couldn’t save", body: e instanceof Error ? e.message : undefined }); }
    finally { setBusy(false); }
  }

  return (
    <Section title="Footer links">
      <div className="space-y-3 px-4 py-4">
        <p className="text-xs text-muted-foreground">Shown at the bottom of the landing page and on the Terms and Privacy pages. An empty box hides that link.</p>
        {FIELDS.map((f) => (
          <label key={f.key} className="block">
            <span className="text-xs text-muted-foreground">{f.label}</span>
            <input className="field mt-1" type={f.type} inputMode={f.type === "email" ? "email" : "url"} autoComplete="off" spellCheck={false} disabled={!loaded}
              placeholder={f.placeholder} value={form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
          </label>
        ))}
        <Button className="w-full py-2.5" disabled={busy || !loaded} onClick={() => void save()}>{busy && <Loader2 className="size-4 animate-spin" />}Save links</Button>
      </div>
    </Section>
  );
}
