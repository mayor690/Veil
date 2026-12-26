"use client";
import { useEffect, useState } from "react";
import { AtSign, Check, Loader2, Lock } from "lucide-react";
import type { Address } from "viem";
import { button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Section } from "@/components/settings/parts";
import { handleProblem, HANDLE_MAX, normalizePublicHandle } from "@/lib/handle-rules";
import { buildRequestLink } from "@/lib/share";
import { notify } from "@/lib/toast";
import { claimHandle, lookupHandle, releaseHandle, type Lookup } from "@/lib/veil/handle-client";
import { useProfile } from "@/lib/veil/profile";
import { cn } from "@/lib/utils";

/** Optional public handle: "@you" in Veil's directory, so people can pay a name instead of pasting an address. */
export function HandleCard({ address }: { address: Address }) {
  const [profile, updateProfile] = useProfile(address);
  const current = profile.handle;
  const listed = !!profile.handlePublic;
  const [draft, setDraft] = useState("");
  const [avail, setAvail] = useState<Lookup | "checking">();
  const [mine, setMine] = useState<Lookup>();
  const [busy, setBusy] = useState<"claim" | "release" | "private" | "">("");
  const [live, setLive] = useState("");

  const handle = normalizePublicHandle(draft);
  const problem = draft ? handleProblem(handle) : undefined;

  // Is the handle on this device still the one the directory points at your wallet?
  useEffect(() => {
    setMine(undefined);
    if (!current || !listed) return;
    let live = true;
    void lookupHandle(current, { fresh: true }).then((r) => { if (live) setMine(r); });
    return () => { live = false; };
  }, [current, listed]);

  // Check, a moment after you stop typing, whether the name is free.
  useEffect(() => {
    setAvail(undefined);
    if (!draft || problem) return;
    setAvail("checking");
    let live = true;
    const t = window.setTimeout(() => { void lookupHandle(handle, { fresh: true }).then((r) => { if (live) setAvail(r); }); }, 450);
    return () => { live = false; window.clearTimeout(t); };
  }, [draft, handle, problem]);

  const takenByOther = avail && avail !== "checking" && avail.status === "found" && avail.address.toLowerCase() !== address.toLowerCase();
  const alreadyYours = avail && avail !== "checking" && avail.status === "found" && !takenByOther;
  const unavailable = avail && avail !== "checking" && avail.status === "unavailable";
  const receiveLink = live ? buildRequestLink({ to: address, handle: live }) : "";
  const canClaim = !!draft && !problem && !takenByOther && !unavailable && avail !== "checking" && !busy;

  async function claim() {
    setBusy("claim");
    try {
      await claimHandle(address, handle);
      updateProfile((p) => ({ ...p, handle, handlePublic: true }));
      setDraft("");
      setLive(handle);
      notify({ tone: "success", title: `@${handle} is live`, body: "People can now pay @" + handle + " from Veil." });
    } catch (e) {
      notify({ tone: "error", title: "Couldn’t claim that handle", body: e instanceof Error ? e.message : undefined });
    } finally { setBusy(""); }
  }
  function keepPrivate() {
    if (problem || !draft) return;
    setBusy("private");
    updateProfile((p) => ({ ...p, handle, handlePublic: false }));
    setDraft("");
    setBusy("");
    notify({ tone: "success", title: `@${handle} saved`, body: "Only you can see it. It isn’t in the directory." });
  }
  async function release() {
    if (!current) return;
    setBusy("release");
    try {
      if (listed) await releaseHandle(address, current);
      updateProfile((p) => ({ ...p, handle: undefined, handlePublic: false }));
      notify({ tone: "info", title: listed ? `@${current} released` : "Handle removed" });
    } catch (e) {
      notify({ tone: "error", title: "Couldn’t release it", body: e instanceof Error ? e.message : undefined });
    } finally { setBusy(""); }
  }

  const status = (() => {
    if (!listed) return <Badge><Lock className="mr-1 size-3" />Private</Badge>;
    if (!mine) return <Badge>Checking</Badge>;
    if (mine.status === "found" && mine.address.toLowerCase() === address.toLowerCase()) return <Badge tone="success"><Check className="mr-1 size-3" />Public</Badge>;
    if (mine.status === "found") return <Badge tone="warning">Now held by someone else</Badge>;
    if (mine.status === "missing") return <Badge tone="warning">Not listed</Badge>;
    return <Badge>Can’t check</Badge>;
  })();

  return (
    <Section title="Your @username" note="This is your name in Veil. It shows in your greeting, on Home and on requests you share. Claim it publicly so people can pay @you, or keep it private.">
      <div className="space-y-4 px-5 py-4 md:px-6">
        {live && live === current && listed && (
          <div role="status" className="rounded-2xl bg-success/10 p-4">
            <p className="flex items-center gap-2 text-sm font-medium text-success"><Check className="size-4" strokeWidth={2.4} />@{live} is live</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">People can now pay @{live} from Veil. Share this link to get paid.</p>
            <div className="mt-3 flex items-center gap-2 rounded-xl bg-card py-1.5 pl-3 pr-1.5">
              <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{receiveLink}</span>
              <button type="button" className={button("secondary", "shrink-0 px-3 py-1.5 text-xs")} onClick={async () => {
                try { await navigator.clipboard.writeText(receiveLink); notify({ tone: "success", title: "Link copied" }); } catch { notify({ tone: "error", title: "Couldn’t copy" }); }
              }}>Copy link</button>
            </div>
          </div>
        )}
        {current ? (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-muted px-4 py-3.5">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 truncate text-base font-medium"><AtSign className="size-4 text-primary" />{current}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{listed ? "Listed in Veil’s directory" : "Only on your devices"}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {status}
              <button type="button" disabled={!!busy} onClick={release} className={button("ghost", "px-3 py-1.5 text-xs")}>
                {busy === "release" ? <Loader2 className="size-3.5 animate-spin" /> : listed ? "Release" : "Remove"}
              </button>
            </div>
          </div>
        ) : (
          <div>
            <label htmlFor="handle-input" className="text-sm font-medium">Choose a handle</label>
            <div className="relative mt-2">
              <span aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground">@</span>
              <input id="handle-input" className={cn("field pl-8", (problem || takenByOther) && "border-warning")} placeholder="beno" maxLength={HANDLE_MAX + 1} autoCapitalize="none" autoCorrect="off" spellCheck={false}
                value={draft} onChange={(e) => setDraft(e.target.value.replace(/^@+/, "").toLowerCase().replace(/[^a-z0-9_]/g, ""))} />
            </div>
            <p className={cn("mt-2 min-h-4 text-xs", problem || takenByOther || unavailable ? "text-warning" : "text-muted-foreground")} aria-live="polite">
              {!draft ? "3 to 20 letters, numbers or underscores." : problem ?? (avail === "checking" ? "Checking…" : takenByOther ? `@${handle} is already taken.` : alreadyYours ? "This one is already yours." : unavailable ? "Public handles aren’t set up on this app yet. You can still keep a private one." : avail?.status === "error" ? avail.message : `@${handle} is available.`)}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={!canClaim} onClick={claim} className={button("primary", "px-4 py-2")}>
                {busy === "claim" ? <Loader2 className="size-4 animate-spin" /> : null}{busy === "claim" ? "Waiting for your wallet" : "Claim publicly"}
              </button>
              <button type="button" disabled={!draft || !!problem || !!busy} onClick={keepPrivate} className={button("ghost", "px-4 py-2")}>Keep it private</button>
            </div>
          </div>
        )}
        <p className="text-xs leading-relaxed text-muted-foreground">
          Your handle is stored by Veil, not on the blockchain. Payments onchain only show wallet addresses. Anyone who knows your handle can look up your wallet address through Veil, the same as with any username service. A private handle stays on your devices and in your encrypted backup.
        </p>
      </div>
    </Section>
  );
}
