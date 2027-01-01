# Testing

| What | Command | Needs |
| --- | --- | --- |
| Contracts (fuzz and invariants included) | `npm run test:contracts` | Foundry |
| App logic (fees, requests, alerts storage, run sync) | `npm run test:app` | Bun |
| Browser flows (open app, sign in, Send, Several people, Add money, Withdraw) | `npm run test:e2e` | A production build, Playwright's browser |

## Browser tests

They use a stand-in wallet that answers like a browser wallet and never signs or sends anything real, so they
need no funds and no accounts. They cover what breaks most easily on a phone: reopening the app with a slow or sleeping
wallet (loader, never the warning or sample data), signing in, a `@username` resolving on Send, the first-payment
notice, and the Add money and Withdraw sheets.

```bash
npx playwright install --with-deps chromium          # once
NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS=0x… npm run build     # the payment contract, so the app is not in "not set up" mode
npm run test:e2e                                      # starts `next start` on port 3100 if it is not already running
```

Moving real money (a full send, a full withdraw) is not covered here: those need a funded wallet and the live privacy
network. Test them by hand on testnet after each deploy, at 0% and at a small fee.
