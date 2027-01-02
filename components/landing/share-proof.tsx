"use client";
import { Check, EyeOff, Info } from "lucide-react";
import { LazyMotion, MotionConfig, m } from "framer-motion";
import { Card } from "@/components/ui/card";
import { ProofDemo } from "./proof-demo";
import { ArtClock, ArtEnd, ArtPick } from "./proof-art";

const heading = "text-2xl font-medium md:text-3xl";
const loadFeatures = () => import("@/lib/motion-features").then((r) => r.default);
const rise = { initial: { opacity: 0, y: 18 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, amount: 0.3 } } as const;

const steps = [
  { Art: ArtPick, title: "Pick a payment and a person", body: "They see that one payment’s amount and nothing else." },
  { Art: ArtClock, title: "Choose how long", body: "No expiry, 7 days or 30 days, with a live countdown." },
  { Art: ArtEnd, title: "Extend it or end it", body: "Add time, or tap End access now." },
] as const;

const sees = ["The amount of that one payment", "Who it was sent to (already public)"];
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
              Let your accountant or a client see one payment, for as long as you choose. Extend or end it any time.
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
            </div>
          </div>

          <ol className="-mx-5 mt-6 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-2 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-3 md:gap-4 md:overflow-visible md:px-0 md:pb-0 [&::-webkit-scrollbar]:hidden">
            {steps.map(({ Art, title, body }, i) => (
              <m.li key={title} {...rise} transition={{ duration: 0.5, delay: i * 0.08 }} className="w-[78%] shrink-0 snap-center sm:w-[56%] md:w-auto">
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
              <span className="font-medium text-foreground">A note on ending access.</span> Veil stops showing the amount once a share ends, but a share is recorded onchain and can’t be pulled back. Share with people you trust.
            </p>
          </m.div>
        </section>
      </LazyMotion>
    </MotionConfig>
  );
}
