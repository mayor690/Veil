import { defineConfig, devices } from "@playwright/test";

/**
 * Browser checks for the flows most likely to break: opening the app, signing in, Send, Add money and Withdraw.
 * They run against a production build (`npm run build`) with a stand-in wallet, so no real funds or accounts are used.
 *   npm run test:e2e
 */
export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:3100", ...devices["Pixel 7"], trace: "retain-on-failure", screenshot: "only-on-failure" },
  webServer: { command: "npx next start -p 3100", url: "http://localhost:3100", reuseExistingServer: true, timeout: 120_000 },
});
