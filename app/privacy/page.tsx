import type { Metadata } from "next";
import { LegalPage } from "@/components/landing/legal-page";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: "Privacy · Veil" };

export default function Privacy() {
  return (
    <LegalPage title="Privacy" updated="1 January 2027">
      <section>
        <h2>What stays private</h2>
        <p>Your balance, your limits and your amounts are encrypted onchain and are read in your own browser. Veil’s servers can’t read them. Who paid whom is visible on the public network, as it is for any transfer.</p>
      </section>
      <section>
        <h2>What Veil keeps</h2>
        <ul>
          <li>Things on your device: your settings, your saved people and your pay runs. You can turn on an encrypted backup. It is locked with a key only you can make, so Veil can’t read it.</li>
          <li>If you claim an @username: the name and the wallet it points to, which are public.</li>
          <li>To run the free network fee and plan features: your wallet address, counts and timestamps, and your network address for a short time to stop abuse. For a Google or email sign-in, a scrambled form of your account id, so each account gets one free setup top-up.</li>
          <li>If you use the optional Auto Pay Agent for a scheduled or signed run, Veil’s server sees the people and amounts in that run so it can send them. Sign-once sends keep amounts encrypted from the server.</li>
        </ul>
      </section>
      <section>
        <h2>Other services Veil uses</h2>
        <p>Zama, for the encryption. Privy, if you sign in with Google or email. Cloudflare Turnstile, for a quick check that you are a person. Public BNB Chain and Ethereum Sepolia nodes, for reading the network. Transak and Daya, only if you choose to buy or cash out. Each has its own privacy notice.</p>
      </section>
      <section><h2>Your choices</h2><p>You can sign out and clear this site’s data in your browser at any time. Anything already recorded onchain stays there.</p></section>
      {SITE.email && <section><h2>Questions</h2><p>Write to <a href={`mailto:${SITE.email}`}>{SITE.email}</a>.</p></section>}
    </LegalPage>
  );
}
