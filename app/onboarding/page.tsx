"use client";
import { button } from "@/components/ui/button";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { Check, EyeOff, Lock, ShieldCheck } from "lucide-react";
import { PolicyForm } from "@/components/policies/policy-form";
import { mockPolicies, type Policy } from "@/lib/policies";
import { openConnect } from "@/lib/connect-ui";
import { useStore } from "@/lib/store";
import { cn, usd } from "@/lib/utils";
import { ChainBadge } from "@/components/chain-badge";
import { Logo } from "@/components/logo";
import Image from "next/image";
import { shortAddress } from "@/lib/wallet";
import { usePrivyRequested } from "@/lib/privy-ui";
import { AppLoader } from "@/components/ui/app-loader";

const STEPS = ["Sign in", "Set a limit", "All set"];
const TITLES = ["Welcome to Veil", "Set a spending limit", "You’re all set"];
const NOTES = ["Private payments that feel like your bank app. Only you can see your balance.",
  "Payments stay inside this. You can change it any time.", "Check the details. This demo sends nothing onchain."];
const primary = button("primary", "w-full py-3");
const quiet = button("ghost", "w-full");
const slide = { enter: (d: number) => ({ opacity: 0, x: 24 * d }), center: { opacity: 1, x: 0 }, exit: (d: number) => ({ opacity: 0, x: -24 * d }) };
const focusHeading = (el: HTMLHeadingElement | null) => el?.focus(); // stable, so it runs once per step

export default function Onboarding() {
  const router = useRouter();
  const [state, update] = useStore();
  const [[step, dir], setPos] = useState([0, 1]);
  const setStep = (n: number) => setPos(([s]) => [n, n > s ? 1 : -1]);
  const [wallet, setWallet] = useState("");
  const [policy, setPolicy] = useState<Policy>();
  const [error, setError] = useState("");

  // Keep the wallet that was just connected. (The local `wallet` stays empty on the real sign-in path, and saving it would sign you out.)
  const finish = (policies: Policy[], connected = state?.wallet || wallet) => { update({ policies, wallet: connected, onboarded: true, demo: !connected.startsWith("0x") }); router.push("/dashboard"); };
  const signingIn = usePrivyRequested();
  const connectedNow = Boolean(state?.wallet?.startsWith("0x"));

  function connect() { setError(""); openConnect(); }

  // The connect sheet saves the account; carry on as soon as a real wallet is connected.
  useEffect(() => {
    // A real wallet goes straight to Home. A spending rule is set up for you on your first payment.
    if (step === 0 && state?.wallet?.startsWith("0x")) finish([], state.wallet);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.wallet]);

  // Signing in (a wallet, or Google or email coming back): show one calm loader, never the welcome page or sample data.
  if (step === 0 && (connectedNow || signingIn)) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-5">
        <AppLoader label={connectedNow ? "Signing you in" : "Finishing sign-in"} />
      </main>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <main className="mx-auto flex min-h-dvh max-w-md flex-col px-5 pb-10 pt-[max(2rem,calc(env(safe-area-inset-top)+1rem))]">
        <div className="flex flex-col items-center gap-3"><Logo /><ChainBadge long /></div>
        <ol className="mt-8 grid grid-cols-3 gap-2">
          {STEPS.map((label, i) => (
            <li key={label} aria-current={i === step ? "step" : undefined} className={cn("text-xs", i > step && "text-muted-foreground")}>
              <span className="mb-2 block h-1 overflow-hidden rounded-full bg-muted">
                <motion.span className="block h-full bg-primary" initial={false} animate={{ width: i <= step ? "100%" : "0%" }} />
              </span>{label}
            </li>
          ))}
        </ol>
        <AnimatePresence mode="wait" initial={false} custom={dir}>
          <motion.section key={step} className="mt-10 md:mt-12" custom={dir} variants={slide} initial="enter" animate="center" exit="exit" transition={{ duration: 0.2, ease: "easeOut" }}>
            <h1 ref={focusHeading} tabIndex={-1} className="text-center text-3xl font-medium outline-none">{TITLES[step]}</h1>
            <p className="mx-auto mt-3 max-w-xs text-center text-sm text-muted-foreground">{NOTES[step]}</p>

            {step === 0 && (
              <div className="mt-8 space-y-4">
                <div className="relative isolate mx-auto h-44 w-full max-w-xs overflow-hidden rounded-[2rem] [clip-path:inset(0_round_2rem)] bg-gradient-to-b from-[var(--hero-from)] to-[var(--hero-to)]">
                  <div aria-hidden className="absolute -right-8 -top-10 size-40 rounded-full bg-white/10 blur-2xl" />
                  <Image src="/people/team.jpg" alt="A smiling woman holding her phone" fill priority sizes="20rem" className="object-cover object-[36%_32%]" />
                  <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-[var(--hero-to)]/55 to-transparent" />
                  <span className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-medium text-[var(--hero-to)]"><Lock className="size-3" />Private</span>
                </div>
                <ul className="mx-auto grid max-w-xs gap-2.5 py-2 text-sm text-muted-foreground">
                  <li className="flex items-center gap-2.5"><EyeOff className="size-4 shrink-0 text-primary" />Only you see your balance and amounts</li>
                  <li className="flex items-center gap-2.5"><ShieldCheck className="size-4 shrink-0 text-primary" />Spending rules keep payments in your limits</li>
                </ul>
                <button className={primary} onClick={connect}>Sign in or connect</button>
                {error && <p role="alert" className="text-sm text-warning">{error}</p>}
                <button className={quiet} onClick={() => finish(mockPolicies)}>Explore with sample data</button>
                <button className={cn(quiet, "text-xs")} onClick={() => { setWallet("Demo wallet"); setStep(1); }}>Try the guided demo</button>
              </div>
            )}

            {step === 1 && (
              <div className="mt-8">
                <div className="flex flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-[var(--shadow-soft)]">
                  <PolicyForm policy={policy} submitLabel="Continue" cancelLabel="Back" onCancel={() => setStep(0)} onSave={(p) => { setPolicy(p); setStep(2); }} />
                </div>
                <button className={cn(quiet, "mt-3")} onClick={() => finish([])}>Skip for now</button>
              </div>
            )}

            {step === 2 && policy && (
              <div className="mt-10 space-y-3">
                <span className="mx-auto mb-8 grid size-16 place-items-center rounded-2xl bg-primary/10"><ShieldCheck className="size-8 text-primary" strokeWidth={1.25} /></span>
                <dl className="mb-6 space-y-3 rounded-3xl border border-border bg-card p-5 text-sm shadow-[var(--shadow-soft)]">
                  {[["Wallet", shortAddress(wallet)], ["Spending rule", policy.name],
                    ["Can pay", policy.recipient], ["Daily limit", usd(policy.daily)], ["Weekly limit", usd(policy.weekly)],
                    ["Needs your OK above", policy.threshold ? usd(policy.threshold) : "Not set"]].map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4"><dt className="text-muted-foreground">{k}</dt><dd className="truncate">{v}</dd></div>
                  ))}
                </dl>
                <button className={primary} onClick={() => finish([policy])}><Check className="mr-2 inline size-4" />Finish</button>
                <button className={quiet} onClick={() => setStep(1)}>Back</button>
              </div>
            )}
          </motion.section>
        </AnimatePresence>
      </main>
    </MotionConfig>
  );
}
