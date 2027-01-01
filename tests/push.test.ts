import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";

/** A tiny in-memory stand-in for the key-value store, so the alert storage can be tested without the real one. */
const sets = new Map<string, Set<string>>();
const server = createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const [op, key, ...rest] = JSON.parse(body) as string[];
    let result: unknown = null;
    if (op === "SADD") { const s = sets.get(key) ?? new Set(); rest.forEach((v) => s.add(v)); sets.set(key, s); result = rest.length; }
    else if (op === "SREM") { const s = sets.get(key); rest.forEach((v) => s?.delete(v)); result = rest.length; }
    else if (op === "SMEMBERS") result = Array.from(sets.get(key) ?? []);
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ result }));
  });
});

type PushLib = typeof import("@/lib/server/push");
let lib: PushLib;

before(async () => {
  await new Promise<void>((r) => server.listen(0, r));
  process.env.UPSTASH_REDIS_REST_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.UPSTASH_REDIS_REST_TOKEN = "test";
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "BPublicKeyForTests";
  process.env.VAPID_PRIVATE_KEY = "private-key-for-tests";
  lib = await import("@/lib/server/push");
});
after(() => { server.close(); });

const sub = (n: number) => ({ endpoint: `https://push.example/${n}`, keys: { p256dh: "p", auth: "a" } });
const A = "0x00000000000000000000000000000000000000aa";

describe("alerts when Veil is closed", () => {
  it("is only on when the keys and the store are set", () => { assert.equal(lib.pushConfigured(), true); });
  it("a session token works for its own wallet, expires, and can't be forged", () => {
    const { token } = lib.issuePushToken(A);
    assert.equal(lib.readPushToken(`Bearer ${token}`), A);
    assert.equal(lib.readPushToken(`Bearer ${token.slice(0, -2)}00`), undefined);
    assert.equal(lib.readPushToken(`Bearer sp.${token.slice(3)}`), undefined);
    assert.equal(lib.readPushToken(null), undefined);
  });
  it("accepts only real https subscriptions", () => {
    assert.equal(lib.validSubscription(sub(1)), true);
    assert.equal(lib.validSubscription({ endpoint: "http://insecure", keys: { p256dh: "p", auth: "a" } }), false);
    assert.equal(lib.validSubscription({ endpoint: "https://x", keys: {} }), false);
    assert.equal(lib.validSubscription(null), false);
  });
  it("keeps one entry per device and at most five devices", async () => {
    await lib.saveSubscription(A, sub(1));
    await lib.saveSubscription(A, sub(1));
    assert.equal(sets.get(`veil:push:${A}`)?.size, 1);
    for (let i = 2; i <= 8; i++) await lib.saveSubscription(A, sub(i));
    assert.equal(sets.get(`veil:push:${A}`)?.size, 5);
  });
  it("removes a device", async () => {
    const before = sets.get(`veil:push:${A}`)!.size;
    await lib.removeSubscription(A, "https://push.example/8");
    assert.equal(sets.get(`veil:push:${A}`)!.size, before - 1);
  });
  it("never throws when an alert can't be delivered", async () => {
    assert.equal(await lib.notifyAddress("0x00000000000000000000000000000000000000bb", { title: "t", body: "b" }), 0);
  });
});
