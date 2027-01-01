import type { Metadata } from "next";
import { LegalPage } from "@/components/landing/legal-page";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: "Terms · Veil" };

export default function Terms() {
  return (
    <LegalPage title="Terms" updated="1 January 2027">
      <section><h2>What Veil is</h2><p>Veil is a demo of private payments on BNB Smart Chain Testnet. The money in it is test money and has no value. Please don’t send real assets to it.</p></section>
      <section><h2>Your wallet and your keys</h2><p>Veil never holds your keys or your money. You are responsible for your wallet, for what you approve, and for what you sign. Sending a payment, a proof or an approval onchain can’t be undone.</p></section>
      <section>
        <h2>Sharing proof</h2>
        <p>When you share a proof, the other person can see that payment’s amount. Once something is recorded on the network, the network can’t take it back. Expiry and ending access work inside Veil: after the time is up, Veil stops showing the amount. It doesn’t change what the network has already recorded.</p>
      </section>
      <section><h2>As is</h2><p>Veil is provided as is, with no promise that it is always available or free of mistakes. The contracts have had internal review and tests, not an independent audit. Features, limits and plans can change or stop.</p></section>
      <section>
        <h2>Fair use</h2>
        <ul>
          <li>Don’t use Veil to break the law or to harm others.</li>
          <li>Don’t try to farm free test fees, for example with many wallets, or to overload the service.</li>
          <li>Don’t try to read other people’s private data.</li>
        </ul>
      </section>
      <section><h2>Not advice</h2><p>Nothing in Veil is financial, legal or tax advice.</p></section>
      {SITE.email && <section><h2>Questions</h2><p>Write to <a href={`mailto:${SITE.email}`}>{SITE.email}</a>.</p></section>}
    </LegalPage>
  );
}
