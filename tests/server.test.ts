import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canonicalIp, clientIpOf, networkKey } from "@/lib/server/ip";

const req = (headers: Record<string, string>) => new Request("https://veil.example/api/sponsor", { headers });

describe("network address", () => {
  it("ignores headers a visitor can set freely", () => {
    assert.equal(clientIpOf(req({ "true-client-ip": "1.2.3.4", "x-vercel-forwarded-for": "203.0.113.9" })), "203.0.113.9");
    assert.equal(clientIpOf(req({ "true-client-ip": "1.2.3.4", "cf-connecting-ip": "5.6.7.8" })), undefined);
  });
  it("prefers the platform's own headers", () => {
    assert.equal(clientIpOf(req({ "x-real-ip": "198.51.100.7", "x-forwarded-for": "9.9.9.9" })), "198.51.100.7");
    assert.equal(clientIpOf(req({ "x-forwarded-for": "9.9.9.9, 10.0.0.1" })), "9.9.9.9");
  });
  it("counts a whole IPv6 /64 as one network", () => {
    const a = networkKey(canonicalIp("2001:db8:abcd:12::1"));
    const b = networkKey(canonicalIp("2001:db8:abcd:12:ffff:1:2:3"));
    assert.equal(a, b);
    assert.notEqual(a, networkKey(canonicalIp("2001:db8:abcd:13::1")));
    assert.equal(networkKey("203.0.113.5"), "203.0.113.5");
    assert.equal(networkKey(undefined), undefined);
  });
});

describe("automatic payments", async () => {
  const { alreadyDone } = await import("@/lib/server/keeper");
  it("treats a run that just finished as done, not failed", () => {
    for (const m of ["reverted with NothingToDo()", "Error: ScheduleInactive()", "ScheduleNotDue"]) assert.equal(alreadyDone(new Error(m)), true, m);
    for (const m of ["OwnerPaused()", "NotOperator()", "HCUTransactionDepthLimitExceeded", "insufficient funds"]) assert.equal(alreadyDone(new Error(m)), false, m);
  });
});
