import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { feeOfGross, grossFor, quickFeeFor } from "@/lib/veil/quick-fee";
import { cleanDue } from "@/lib/share";
import { daysUntil, dueState, reminderText } from "@/lib/veil/requests";
import { holdStatus, waitLabel } from "@/lib/veil/new-payee";
import { toCsv } from "@/lib/csv";

describe("quick send fee", () => {
  it("charges nothing at 0 bps", () => {
    assert.equal(grossFor(1_000_000n, 0), 1_000_000n);
    assert.equal(quickFeeFor(1_000_000n, 0), 0n);
  });
  it("adds the fee on top so the person gets at least what was typed", () => {
    for (const bps of [1, 30, 50, 100]) {
      for (const units of [1n, 9_999n, 10_000n, 1_000_000n, 123_456_789n, 10n ** 12n]) {
        const gross = grossFor(units, bps);
        const net = gross - feeOfGross(gross, bps);
        assert.ok(net >= units, `bps ${bps} units ${units}: net ${net}`);
        // and the person is never given much more than asked for: at most the rounding of one step
        assert.ok(net - units <= BigInt(bps) + 1n, `bps ${bps} units ${units}: over by ${net - units}`);
      }
    }
  });
  it("matches the relay's own numbers", () => {
    // 100 USDC at 0.30%: pull 100.3, the relay keeps 0.3
    assert.equal(grossFor(100_000_000n, 30), 100_300_000n);
    assert.equal(feeOfGross(100_300_000n, 30), 300_000n);
  });
  it("never takes more than the cap of 1%", () => {
    const gross = 10n ** 15n;
    assert.ok(feeOfGross(gross, 100) * 100n <= gross);
  });
});

describe("request due dates", () => {
  const now = Date.parse("2027-01-01T12:00:00Z");
  it("accepts a real date and rejects the rest", () => {
    assert.equal(cleanDue("2027-01-15", now), "2027-01-15");
    for (const bad of ["", "tomorrow", "2027-13-01", "2027-02-31", "2099-01-01", "1999-01-01", "2027-1-5"]) assert.equal(cleanDue(bad, now), undefined, bad);
  });
  it("says how urgent a due date is", () => {
    const today = new Date(2027, 0, 1, 9, 0, 0);
    assert.equal(daysUntil("2027-01-01", today), 0);
    assert.equal(dueState("2027-01-01", today)?.text, "Due today");
    assert.equal(dueState("2027-01-02", today)?.text, "Due tomorrow");
    assert.equal(dueState("2027-01-10", today)?.text, "Due in 9 days");
    assert.equal(dueState("2026-12-30", today)?.text, "Overdue by 2 days");
    assert.equal(dueState("2026-12-31", today)?.tone, "late");
    assert.equal(dueState(undefined, today), undefined);
  });
  it("writes a reminder that carries the link", () => {
    const text = reminderText({ amount: "250", memo: "March invoice", link: "https://veil.example/payouts?to=0x1" });
    assert.match(text, /\$250/);
    assert.match(text, /March invoice/);
    assert.match(text, /https:\/\/veil\.example/);
  });
});

describe("first payment wait", () => {
  const A = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  const B = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
  const now = 1_000_000;
  it("does nothing when there is no wait or nobody new", () => {
    assert.equal(holdStatus({}, [A], 0, now).status, "none");
    assert.equal(holdStatus({}, [], 1, now).status, "none");
  });
  it("asks to start the clock, then waits, then opens", () => {
    assert.equal(holdStatus({}, [A], 1, now).status, "start");
    assert.equal(holdStatus({ [A]: now + 60_000 }, [A], 1, now).status, "waiting");
    assert.equal(holdStatus({ [A]: now - 1 }, [A], 1, now).status, "ready");
  });
  it("waits for the slowest person in a group", () => {
    assert.equal(holdStatus({ [A]: now - 1, [B]: now + 5_000 }, [A, B], 1, now).status, "waiting");
    assert.equal(holdStatus({ [A]: now - 1 }, [A, B], 1, now).status, "start");
  });
  it("describes the wait in plain words", () => {
    assert.equal(waitLabel(now + 30 * 60_000, now), "in 30 minutes");
    assert.equal(waitLabel(now + 3 * 3_600_000, now), "in 3 hours");
  });
});

describe("spreadsheet export", () => {
  it("keeps exported text from running as a formula", () => {
    assert.equal(toCsv([["=1+1", "+cmd", "-2", "@x"]]), "'=1+1,'+cmd,'-2,'@x");
  });
  it("quotes commas and quotes", () => {
    assert.equal(toCsv([["a,b", 'say "hi"']]), '"a,b","say ""hi"""');
  });
});

import { dayaLabel } from "@/lib/daya-shared";
import { appMode } from "@/lib/veil/app-mode";

describe("naira top-up wording", () => {
  it("never says money went to your bank when you bought USDC", () => {
    assert.equal(dayaLabel("completed", "buy").label, "USDC added");
    assert.equal(dayaLabel("completed", "buy", true).label, "Test top-up done");
    assert.equal(dayaLabel("completed", "sell").label, "Sent to your bank");
    assert.equal(dayaLabel("completed").label, "Sent to your bank");
  });
});

describe("what the app shows on reopen", () => {
  const base = { settled: true, hasContract: true, unreachable: false, onNetwork: true, demoChosen: false };
  it("keeps loading until the saved wallet is back", () => {
    assert.equal(appMode({ ...base, settled: false, connected: true }), "loading");
  });
  it("never shows sample data to a connected wallet", () => {
    assert.equal(appMode({ ...base, connected: true, demoChosen: true }), "live");
    assert.equal(appMode({ ...base, connected: false, demoChosen: true }), "demo");
    assert.equal(appMode({ ...base, connected: false }), "guest");
  });
});

import { isDueSoon, reconcileRun, type PayRun } from "@/lib/veil/runs";

describe("automatic runs after the Auto Pay Agent has paid", () => {
  const today = new Date().toISOString().slice(0, 10);
  const run: PayRun = { id: "r", name: "Daily settlement", cadence: "once", nextDue: today, policyId: 1, lines: [], scheduleId: 5 };
  it("marks a finished one-time schedule done", () => {
    assert.equal(reconcileRun(run, { cadence: 0, nextDue: 0, runsDone: 1, active: false })?.done, true);
  });
  it("leaves an unfinished schedule alone", () => {
    assert.equal(reconcileRun(run, { cadence: 0, nextDue: 1, runsDone: 0, active: true }), undefined);
  });
  it("moves a recurring run to the next due date", () => {
    const monthly: PayRun = { ...run, cadence: "monthly", nextDue: "2027-01-01" };
    const next = reconcileRun(monthly, { cadence: 4, nextDue: Date.UTC(2027, 1, 1, 9) / 1000, runsDone: 1, active: true });
    assert.equal(next?.nextDue, "2027-02-01");
    assert.equal(next?.lastRun, "2027-01-01");
  });
  it("never asks you to review an automatic run", () => {
    assert.equal(isDueSoon(run), false);
    assert.equal(isDueSoon({ ...run, scheduleId: undefined }), true);
  });
});
