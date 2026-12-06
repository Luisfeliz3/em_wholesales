# QA branch: initial audit and runbook

Use Node 22. From the repository root run:
```sh
npm ci
npm ci --prefix backend --ignore-scripts
npm ci --prefix frontend
node --test backend/tests/checkout.test.js
CI=true npm --prefix frontend test -- --watchAll=false
```
Start the backend against a disposable MongoDB replica set using Stripe test keys, following the main README. Then run:
```sh
node --test qa/api.test.cjs
```
The API suite is read-only and restricted to loopback. Some tests intentionally express desired behavior that the current code appears to violate. No production data or payment keys should be used.

## Static review findings (not runtime verified)
- High: GET /products/:id uses findById without checking isActive; hidden products may be publicly accessible.
- Medium: catalog pagination is not validated or capped; limit=0 may remove the limit.
- Medium: raw search regex and malformed attributes JSON may produce 500 responses; validate input and escape literal search terms.
- Medium: search count excludes tag matches although results include them, so pagination may disagree.
- Medium: order creation falls back to first variant for unknown size; reject invalid choices instead.
- Low: /api/test-upload is registered after the API 404 handler and is unreachable.
- Low: backend npm test is a placeholder; root start:front references an undefined script.

## Scenario matrix and synthetic data
Use isolated fixtures: active product A ($20, stock 5), active product B ($50, stock 0), hidden product C ($10, stock 3), product D with two variants (stock 1 and 3). Use two distinct shoppers and one admin with unique test-only emails and locally generated passwords. Never reseed a shared database.

| ID | Scenario | Expected |
|---|---|---|
| CAT-01 | Search, category, sort, pagination | Active matching products only; totals consistent |
| CAT-02 | Hidden product direct URL | 404 |
| AUTH-01 | Register, login, invalid password, expired token | Valid session only for valid credentials |
| AUTH-02 | Shopper attempts admin write | 403 |
| CART-01 | Add, change, remove, reload | Quantities and persistence correct |
| ORD-01 | Zero, negative, fractional quantity | 400 |
| ORD-02 | Duplicate product lines exceed stock | 409 |
| ORD-03 | Unknown variant | 400 or 409 |
| ORD-04 | Client supplies false price | Server catalog price used |
| ORD-05 | Retry same checkout ID | Same order, no duplicate |
| ORD-06 | Shopper B reads shopper A order | 403 |
| PAY-01 | Stripe test success and decline | Paid only after verification; decline recoverable |
| PAY-02 | Duplicate webhook / confirmation | Stock and payment settled once |
| PAY-03 | Concurrent purchase of last unit | At most one capture |
| PAY-04 | Cancel authorization | Reserved inventory restored once |
| UI-01 | Browse, cart, sign in, shipping, payment, receipt | Complete journey and correct totals |
| UI-02 | Admin create/edit/hide product | Storefront reflects changes |

Authenticated, browser, database concurrency and Stripe tests remain manual/planned, not automated by this initial commit. Fixture descriptions are specifications, not a database seed script. No test execution has been verified.
