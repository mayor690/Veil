import { expect, test } from "@playwright/test";
import { stubWallet } from "./wallet";

const WARNING = /Couldn.t reach the network/;

test.describe("opening the app", () => {
  test("the landing page has no sample-data banner and shows Share proof", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Showing sample data")).toHaveCount(0);
    await expect(page.locator("#proof")).toBeVisible();
  });

  test("a signed-out visitor is never shown a balance as if it were theirs", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page.getByText(WARNING)).toHaveCount(0);
    await expect(page.getByText(/Sign in|Get started|Welcome/i).first()).toBeVisible();
  });
});

test.describe("reopening with a saved wallet", () => {
  test("a slow wallet shows the loader, never the warning or sample data", async ({ page }) => {
    await stubWallet(page, { delay: 6_000, remembered: true });
    await page.goto("/dashboard");
    await expect(page.getByText("Opening your account")).toBeVisible();
    await expect(page.getByText(WARNING)).toHaveCount(0);
    await expect(page.getByText(/Demo mode/)).toHaveCount(0);
    await expect(page.getByText("Opening your account")).toBeHidden({ timeout: 40_000 });
    await expect(page.getByText(WARNING)).toHaveCount(0);
  });

  test("a wallet that wakes up late recovers by itself", async ({ page }) => {
    await stubWallet(page, { asleep: true, remembered: true });
    await page.goto("/dashboard");
    await expect(page.getByText("Still connecting")).toBeVisible({ timeout: 45_000 });
    await page.evaluate(() => { (window as unknown as { __walletUp: boolean }).__walletUp = true; });
    await expect(page.getByText("Still connecting")).toBeHidden({ timeout: 90_000 });
  });
});

const BENO = "0x2222222222222222222222222222222222222222";
const handle = (page: import("@playwright/test").Page) =>
  page.route("**/api/handles/beno", (r) => r.fulfill({ json: { handle: "beno", address: BENO, claimedAt: 1 } }));

test.describe("signing in", () => {
  test("a wallet can sign in from the sign-in sheet", async ({ page }) => {
    await stubWallet(page);
    await page.goto("/dashboard");
    await page.getByRole("button", { name: /Sign in|Connect/i }).first().click();
    await page.getByText("Test wallet").first().click();
    await expect(page.getByText(WARNING)).toHaveCount(0);
    await expect(page.getByText("Private balance").first()).toBeVisible({ timeout: 40_000 });
  });
});

test.describe("sending", () => {
  test.beforeEach(async ({ page }) => {
    await stubWallet(page, { remembered: true });
    await handle(page);
  });

  test("one person: a @username resolves and a first payment is flagged", async ({ page }) => {
    await page.goto("/payouts");
    await expect(page.getByText("Who are you paying?")).toBeVisible();
    // The wallet-ready banner shows once the account has finished loading, so typing is not lost to a re-render.
    await expect(page.getByText("Get your first test tBNB")).toBeVisible({ timeout: 40_000 });
    await page.getByPlaceholder("Name, @username or address").fill("@beno");
    await page.getByText("Look up @beno").click();
    await expect(page.getByText("0x2222…2222")).toBeVisible();
    await page.getByRole("button", { name: /\$100/ }).first().click();
    await expect(page.getByText(/First payment to @beno/)).toBeVisible();
    // A wallet with nothing in it cannot send, and is told why rather than failing in the wallet.
    await expect(page.getByText(/Add money first/)).toBeVisible();
    await expect(page.getByRole("button", { name: /Send .*100.* to @beno/ })).toBeDisabled();
  });

  test("several people: nothing can be sent until someone is chosen", async ({ page }) => {
    await page.goto("/payouts");
    await page.getByText("Several people").first().click();
    await expect(page.getByRole("button", { name: /Choose who to pay/ })).toBeDisabled();
    await page.getByPlaceholder("Name, @username or address").fill("@beno");
    await expect(page.getByText(/@beno/).first()).toBeVisible();
  });
});

test.describe("adding and withdrawing money", () => {
  test.beforeEach(async ({ page }) => { await stubWallet(page, { remembered: true }); });

  test("Add money opens with its ways to add", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("button", { name: /Add money/ }).first().click();
    await expect(page.getByRole("dialog").getByText("Add money").first()).toBeVisible();
    // The close button carries a ring, and pulses it out when the sheet opens.
    await expect(page.getByRole("dialog").getByRole("button", { name: "Close" }).locator("span[aria-hidden]")).toHaveCount(1);
    await expect(page.getByText("My wallet").first()).toBeVisible();
  });

  test("Withdraw tells an empty balance to add money first", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("button", { name: /Withdraw/ }).first().click();
    await expect(page.getByText(/Your private balance is empty/)).toBeVisible();
    await expect(page.getByRole("button", { name: /^Withdraw$/ }).last()).toBeDisabled();
  });
});
