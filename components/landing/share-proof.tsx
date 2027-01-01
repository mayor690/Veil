"use client";
import { Check, EyeOff, Info, Link2, Layers, PenLine } from "lucide-react";
import { LazyMotion, MotionConfig, m } from "framer-motion";
import { Card } from "@/components/ui/card";
import { ProofDemo } from "./proof-demo";
import { ArtClock, ArtEnd, ArtPick } from "./proof-art";

const heading = "text-2xl font-medium md:text-3xl";
const loadFeatures = () => import("@/lib/motion-features").then((r) => r.default);
const rise = { initial: { opacity: 0, y: 18 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, amount: 0.3 } } as const;

const steps = [
  { Art: ArtPick, title: "Pick one payment and one person", body: "Choose the payment and someone you trust, like your accountant. They get that payment’s amount and nothing else." },
  { Art: ArtClock, title: "Choose how long it lasts", body: "No expiry, 7 days or 30 days. Activity shows a live countdown, and the bell warns you before a share runs out." },
  { Art: ArtEnd, title: "Extend it or end it", body: "Add more time, or tap End access now. Veil stops showing them the amount, and they see that the proof has expired." },
] as const;

const sees = ["The amount of that one payment", "Who it was sent to, which is public on the network anyway"];
const never = ["Your balance", "Your other payments", "Your spending limits"];

/** Share proof, in full: a playable demo of the countdown, three illustrated steps, and what is and isn't shared. */
export function ShareProof() {
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={loadFeatures}>
        <section id="proof" className="scroll-mt-28 max-md:scroll-mt-36 border-t border-border py-16 md:py-24">
          <m.div {...rise} transition={{ duration: 0.5 }}>
            <p className="text-xs font-medium uppercase tracking-[0.1em] text-primary">Share proof</p>
            <h2 className={`mt-3 max-w-2xl text-pretty ${heading} md:leading-[1.15]`}>Show one payment. Then close the door.</h2>
            <p className="mt-4 max-w-2xl text-pretty text-sm leading-relaxed text-muted-foreground md:text-base">
              Your accountant, a client or a partner sometimes needs to see what you paid. Share one payment with them, choose how long they can see it, and extend or end it whenever you like. Everything else stays private.
            </p>
          </m.div>

          <div className="mt-10 grid items-start gap-6 lg:grid-cols-[1.1fr_1fr] lg:gap-10">
            <m.div {...rise} transition={{ duration: 0.55 }}><ProofDemo /></m.div>

            <div className="space-y-4">
              <m.div {...rise} transition={{ duration: 0.55, delay: 0.08 }}>
                <Card className="p-6">
                  <h3 className="font-medium">Exactly what they get</h3>
                  <ul className="mt-4 space-y-2.5">
                    {sees.map((t) => <li key={t} className="flex gap-3 text-sm"><Check className="mt-0.5 size-4 shrink-0 text-success" />{t}</li>)}
                  </ul>
                  <div className="my-4 h-px bg-border" />
                  <p className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">Never shared</p>
                  <ul className="mt-3 space-y-2.5">
                    {never.map((t) => <li key={t} className="flex gap-3 text-sm text-muted-foreground"><EyeOff className="mt-0.5 size-4 shrink-0" />{t}</li>)}
                  </ul>
                </Card>
              </m.div>

              <m.ul {...rise} transition={{ duration: 0.55, delay: 0.14 }} className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
                {([[Link2, "A proof link", "Send a link that opens just that payment."], [Layers, "Several at once", "Share a batch of payments in one go."], [PenLine, "Sign once", "Let the Auto Pay Agent cover the network fee."]] as const).map(([Icon, title, body]) => (
                  <li key={title} className="rounded-2xl border border-border bg-card p-4 shadow-[var(--shadow-soft)]">
                    <Icon className="size-4 text-primary" strokeWidth={1.7} />
                    <p className="mt-2.5 text-sm font-medium">{title}</p>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{body}</p>
                  </li>
                ))}
              </m.ul>
            </div>
          </div>

          <ol className="mt-6 grid gap-4 md:grid-cols-3">
            {steps.map(({ Art, title, body }, i) => (
              <m.li key={title} {...rise} transition={{ duration: 0.5, delay: i * 0.08 }}>
                <Card className="h-full p-4">
                  <Art />
                  <div className="px-2 pb-2 pt-5">
                    <span className="font-mono text-xs text-muted-foreground">0{i + 1}</span>
                    <h3 className="mt-1.5 font-medium">{title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{body}</p>
                  </div>
                </Card>
              </m.li>
            ))}
          </ol>

          <m.div {...rise} transition={{ duration: 0.5 }} className="mt-6 flex gap-3.5 rounded-3xl border border-warning/30 bg-warning/[0.06] p-5 text-sm leading-relaxed">
            <Info className="mt-0.5 size-5 shrink-0 text-warning" strokeWidth={1.7} />
            <p className="text-pretty text-muted-foreground">
              <span className="font-medium text-foreground">An honest note on ending access.</span> A share is recorded on the network, and the network can’t take it back. Expiry and End access now make Veil stop showing the amount. Someone who already looked may have kept a note, so share with people you trust.
            </p>
          </m.div>
        </section>
      </LazyMotion>
    </MotionConfig>
  );
}
