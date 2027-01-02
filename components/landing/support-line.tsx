"use client";
import { useSite } from "@/lib/site-client";

/** "Questions? Write to …", only when a support email is set. */
export function SupportLine() {
  const { email } = useSite();
  if (!email) return null;
  return <section><h2>Questions</h2><p>Write to <a href={`mailto:${email}`}>{email}</a>.</p></section>;
}
