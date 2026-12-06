# Orders module

[Repository](https://github.com/Nas10ka/Orders-module---e-commerce-project) · [How to run](HOWTORUN.md) · [Specification](specs/001-manage-orders/spec.md) · [OpenAPI contract](specs/001-manage-orders/contracts/openapi.yaml) · [Tasks](specs/001-manage-orders/tasks.md)

An existing sample customer can browse products, edit a basket, review server-calculated prices (discounts + GB/IE VAT), reserve stock for ten minutes, simulate payments, inspect delivered confirmation emails in a local mailbox, browse order history, and request a full refund. Payments, refunds, and email delivery are local simulations; the sample email selector acts as a demo identity switcher.

## Screenshots

| Catalogue (desktop) | Checkout & price breakdown (desktop) |
| --- | --- |
| ![Catalogue desktop](evidence/catalogue-desktop-1280.png) | ![Checkout desktop](evidence/checkout-desktop-1280.png) |

| Order detail & payment countdown (desktop) | Simulated confirmation mailbox (desktop) |
| --- | --- |
| ![Order detail awaiting payment desktop](evidence/awaiting-payment-desktop-1280.png) | ![Simulated mailbox desktop](evidence/mailbox-desktop-1280.png) |

<details>
<summary>More screenshots: refunded order detail &amp; mobile (360 px)</summary>

| Refunded order detail (desktop) | Catalogue (360 px mobile) | Checkout (360 px mobile) | Simulated mailbox (360 px mobile) |
| --- | --- | --- | --- |
| ![Refunded order desktop](evidence/refunded-desktop-1280.png) | ![Catalogue mobile](evidence/catalogue-phone-360.png) | ![Checkout mobile](evidence/checkout-phone-360.png) | ![Mailbox mobile](evidence/mailbox-phone-360.png) |

</details>

---

## 1. Setup & Quick Start (§8.1–§8.2)

Requires **Docker with Compose v2+**. Host Node.js is optional; containers provide Node.js 24, MongoDB 8.0, and Chromium locked to Playwright. For full step-by-step instructions and troubleshooting, see [HOWTORUN.md](HOWTORUN.md).

Start the complete stack from the repository root:

```sh
./run-local.sh
```

Equivalent manual commands:

```sh
docker compose build
docker compose up -d mongo
docker compose run --rm init
docker compose up -d --wait api worker web
```

- **Web app:** http://localhost:5173 (proxies `/api` to NestJS)
- **API:** http://localhost:3000/api (`GET /api/health` checks database readiness)
- **Stop while preserving data:** `docker compose down` (data persists in the named `orders-data` volume; `docker compose down -v` resets it)
- **Re-running `init` is idempotent:** it initiates `rs0`, creates indexes, and insert-only seeds missing fixtures without resetting stock, counters, orders, attempts, or pending jobs.

### Configuration & Sample Data

| Setting | Default / purpose |
| --- | --- |
| `MONGODB_URI` | `mongodb://mongo:27017/orders?replicaSet=rs0` (internal Compose network) |
| `MAILBOX_MODE` | `deliver` (default) or `paused` to simulate email delivery outages; recreate `worker` to apply |
| `PORT` | `3000` (API) |
| `API_PROXY` | `http://api:3000` inside Compose (`http://localhost:3000` for host dev) |
| `FIXTURES_DIR` | Optional init-only directory for `customers.json` / `products.json` (defaults to `fixtures/`) |
| `MONGODB_DATABASE` | Test harness override; normal app uses the URI database |

See [.env.example](.env.example). Because the assessment supplied data structures rather than source JSON records, repeatable fictional fixtures are bundled under `fixtures/` (original records can be mounted into `init` via `-v /absolute/records:/records:ro -e FIXTURES_DIR=/records`).

| Email | Country / currency | Completed / abandoned | Coupons |
| --- | --- | --- | --- |
| `alex@example.test` | GB / GBP | 4 / 2 | `FURN10` (10% furniture), `ALL10` (10% any), `FREE100` (100% any), `OLD10` (expired), `ALEX5` (5% electronics) |
| `bea@example.test` | IE / GBP | 0 / 0 | `FURN10` (10% furniture) |
| `cara@example.test` | IE / EUR | 0 / 0 | `FURN10` (10% furniture) |
| `empty@example.test` | GB / GBP | 0 / 0 | None |

| Product ID | Category | GBP / EUR minor units | Available | Backorders |
| --- | --- | --- | ---: | --- |
| `chair` | furniture | 1999 / 1999 | 30 | No |
| `radio` | electronics | 1000 / 1000 | 20 | No |
| `lamp` | electronics | 1000 / 1000 | 1 | No |
| `shelf` | furniture | 1200 / 1200 | 1 | Yes |
| `token` | none | 5 / 5 | 20 | No |
| `gbp-only` | none | 350 / missing | 2 | No |

Prices exclude VAT. Products without a price in the selected customer's currency are hidden in the catalogue UI and rejected on the API (`422 PRICE_UNAVAILABLE`); a listed zero is valid.

### API Walkthrough (Paused Delivery & Replay)

Every order/mailbox route requires `X-Customer-Email`; every mutation requires `Idempotency-Key`. Optional tools: `curl --json`, `jq`, `uuidgen`.

```sh
api=http://localhost:3000/api
customer=alex@example.test
basket='{"items":[{"productId":"chair","quantity":2},{"productId":"radio","quantity":1}],"couponCode":"FURN10"}'

# 1. Review and create order (expect subtotal 4998, discount 400, VAT 920, total 5518, 8-digit reference)
review=$(curl -fsS -H "X-Customer-Email: $customer" --json "$basket" "$api/order-reviews")
printf '%s\n' "$review" | jq '.checkout | {subtotalMinor,discountMinor,vatMinor,totalMinor}'
token=$(printf '%s' "$review" | jq -er '.reviewToken')
placement=$(jq -cn --argjson basket "$basket" --arg token "$token" '$basket + {reviewToken:$token}')
order=$(curl -fsS -H "X-Customer-Email: $customer" -H "Idempotency-Key: $(uuidgen)" --json "$placement" "$api/orders")
ref=$(printf '%s' "$order" | jq -er '.reference')

# 2. Pause email delivery, then pay (order confirms immediately while mailbox stays empty)
MAILBOX_MODE=paused docker compose up -d --no-deps --force-recreate --wait worker
curl -fsS -H "X-Customer-Email: $customer" -H "Idempotency-Key: $(uuidgen)" --json '{"simulate":"success"}' "$api/orders/$ref/payments" | jq .
curl -fsS -H "X-Customer-Email: $customer" "$api/orders/$ref" | jq '{orderStatus,paymentStatus,confirmation}'

# 3. Restart, resume delivery, and inspect the delivered receipt (HTTP, /mailbox UI, or MongoDB)
docker compose restart api worker
MAILBOX_MODE=deliver docker compose up -d --no-deps --force-recreate --wait worker
curl -fsS -H "X-Customer-Email: $customer" "$api/mailbox" | jq '.receipts'

# 4. Discard first full-refund reply, then replay with the same Idempotency-Key
refund_key=$(uuidgen)
curl -fsS -o /dev/null -H "X-Customer-Email: $customer" -H "Idempotency-Key: $refund_key" --json '{"simulate":"success"}' "$api/orders/$ref/refunds"
curl -fsS -H "X-Customer-Email: $customer" -H "Idempotency-Key: $refund_key" --json '{"simulate":"success"}' "$api/orders/$ref/refunds" | jq '{id,paymentId,amountMinor,currency}'
```

The repeatable live verifier script is [scripts/verify-local.cjs](scripts/verify-local.cjs) (`prepare`, `verify-init`, `pay-paused`, `mark-recovery`, `verify-delivery`).

---

## 2. Architecture (§8.3)

### Local Assessment Architecture

```mermaid
flowchart LR
  browser["Browser: React, Tailwind, Zustand"] -->|"HTTP JSON + selected email"| api["NestJS HTTP API"]
  api -->|"local success / decline / failure"| simulator["Financial simulators"]
  api -->|"atomic inventory, order, attempt and counter transitions"| db[("MongoDB rs0")]
  api -->|"same payment commit"| outbox["Confirmation outbox in MongoDB"]
  api -->|"read-only scoped receipts"| mailbox["Persistent simulated mailbox"]
  worker["Independent NestJS worker"] -->|"scan deadlines; release held units"| db
  worker -->|"claim due jobs with leases"| outbox
  outbox -->|"immutable paid payload"| worker
  worker -->|"majority insert once per order"| mailbox
  worker -->|"token-guarded acknowledgement"| outbox
```

### Proposed Production Architecture

```mermaid
flowchart LR
  customer["Customer browser"] -->|"assets"| cdn["CDN"]
  customer -->|"authenticated HTTPS"| lb["Load balancer"] --> apis["Stateless API replicas"]
  apis -->|"transactions + durable operation IDs"| storage[("HA MongoDB + tested backups")]
  apis -->|"provider idempotency keys"| psp["Payment / refund provider"]
  psp -->|"verified callbacks"| apis
  workers["Independent expiry / delivery workers"] <-->|"deadlines, outbox, leases"| storage
  workers -->|"delivery key + saved payload"| email["Email provider"] --> inbox["Customer inbox"]
  workers -.->|"permanent bounces / max retries"| dlq["Dead-letter queue & alerts"]
  apis -.-> observability["Logs, metrics, alerts"]
  workers -.-> observability
```

### Implemented vs. Simulated vs. Production Additions

| Layer | Local implementation | Production addition |
| --- | --- | --- |
| **API & Workers** | Implemented: separate NestJS HTTP API and standalone worker processes sharing domain services against MongoDB `rs0` | Horizontal stateless API replicas behind HTTPS LB + independently scaled expiry/delivery workers |
| **Payments & Refunds** | Simulated locally (`success` / `decline` / `fail`) with durable `attempts`, idempotency keys, and unique single-success indexes | Real PSP integration with provider idempotency keys, signed webhook verification, and late-authorization reconciliation |
| **Confirmation Emails** | Simulated locally via transactional MongoDB outbox, 10 s leases, exponential backoff retries (1/2/4/8 s), and persistent `mailbox` collection exposed at `GET /api/mailbox` and `/mailbox` | Real email provider with delivery keys, bounded retry caps + DLQ + alerting, and a dedicated queue/broker (SQS, RabbitMQ, or BullMQ) at higher scale |
| **Identity & Storage** | Demo `X-Customer-Email` selector + single-node local MongoDB `rs0` volume | Authenticated customer identity (JWT/session) + managed HA MongoDB replica set with tested backups |

---

## 3. Technical Decisions & Assumptions (§8.4)

### Key Technical Decisions
- **Runtime & Persistence:** Node.js 24, strict TypeScript, NestJS (separate HTTP and standalone worker contexts sharing domain code), and MongoDB 8.0 (`rs0`) via the native Node.js driver so sessions, snapshot reads, majority commits, and write-conflict retries remain explicit.
- **Frontend:** React + Vite + Tailwind CSS with a small Zustand draft store (persisted per tab in `sessionStorage`) sharing the editable basket and selected email across Catalogue and Checkout while clearing owned state and discarding stale responses on customer switches.
- **Exact Money & VAT:** Integer minor units (`BigInt` intermediate math, exact decimal coupon ratios, half-up rounding per aggregated product line). Standard VAT rates are **20% for GB** ([GOV.UK](https://www.gov.uk/vat-rates)) and **23% for IE** ([Irish Revenue](https://www.revenue.ie/en/vat/vat-rates/search-vat-rates/current-vat-rates.aspx)), selected by delivery country; currency is selected by customer profile with no currency conversion.
- **Order References:** Randomly generated 8-digit numeric strings (`10000000`–`99999999`) via `crypto.randomInt` with an in-transaction existence check — readable for customers, non-enumerable, fixed-width for lexicographic tie-breaks, and free of shared-counter write contention.
- **Concurrency & Idempotency:** Deterministic `reviewToken` detects price/coupon/stock drift between review and creation (`409 REVIEW_CHANGED`). Creation locks customer/coupon and sorted product revisions in one transaction. Unique indexes on `(customerId, creationKey)`, `(orderReference, kind, key)`, and partial unique `(orderReference, kind)` where `outcome = succeeded` prevent duplicate orders, charges, or refunds across retries and instances.
- **Deadlines & Autonomous Expiry:** Fixed 600,000 ms window checked against an injectable UTC clock sampled *after* acquiring the order write lock (`now < expiresAt`; equality commits expiry). The background worker scans an ordinary `(orderStatus, expiresAt)` index every second so expired orders release stock, update counters, and remain in history (unlike MongoDB TTL deletion).
- **Durable Confirmation Outbox:** Payment commits the confirmation outbox record atomically; delivery runs outside the payment transaction using 10-second leases, token-guarded acknowledgements, and insert-only `mailbox` upserts keyed by `orderReference`. Order detail polls read-only confirmation status while `pending`, and `/mailbox` displays delivered receipts scoped to owned orders.

### Business Assumptions (Resolving Intentional Assessment Gaps)
- **Stock reservation timing:** Reserve available units at order creation for 10 minutes; payment consumes the reservation; unpaid expiry releases only held units; full refunds return money only and do not restock goods. Non-backorderable items cap/disable UI quantity controls at `inStock`; backorderable items display `"Backorder available"` and show the `in stock · backordered` split.
- **Coupons:** At most one active customer-owned coupon per order, reusable across eligible orders while unexpired.
- **Currency availability:** Products missing a price in the selected customer's currency are hidden on the catalogue UI (all products remain visible when browsing anonymously) and rejected with `422 PRICE_UNAVAILABLE` on the API.
- **Ownership scoping:** Order history, detail, payment, refund, and simulated mailbox reads are scoped strictly to the selected sample customer email; foreign references return the same `404 ORDER_NOT_FOUND` as absent references.
- **Counters:** `completedOrdersCount` increments once on successful payment (and is not decremented on refund); `abandonedOrdersCount` increments once on unpaid expiry.

Full decision record: [spec.md](specs/001-manage-orders/spec.md#approved-decisions) · [research.md](specs/001-manage-orders/research.md) · [data-model.md](specs/001-manage-orders/data-model.md).

---

## 4. Automated Tests (§8.5)

Run all suites inside Docker against the real MongoDB `rs0` replica set and locked Playwright Chromium:

```sh
docker compose run --rm checks npm run test:unit
docker compose run --rm checks npm run test:integration
docker compose run --rm checks npm run test:e2e
```

| Suite | Latest verified result | Baseline evidence log |
| --- | --- | --- |
| `npm run build` / `docker compose build` | Strict TypeScript API + Vite web builds passed (`0` errors) | [Build](evidence/compose-build-final.txt) |
| `npm run test:unit` | **6 / 6 passed** (1 suite, 1.4 s) — GB/IE worked pricing, half-up rounding, duplicate aggregation, overflow | [Unit](evidence/final-unit.txt) |
| `npm run test:integration` | **57 / 57 passed** (15 suites, 14.6 s) — contracts, coupons, last-unit races, exact-deadline boundary, expiry/delivery recovery, mailbox scoping, 8-digit references, refund replay | [Integration](evidence/final-integration.txt) |
| `npm run test:e2e` | **18 / 18 passed** (9 tests × `360 px` and `1280 px`, 31.4 s) — full checkout/payment/refund journey, stock/backorder UI guards, EUR currency hiding, confirmation status & `/mailbox` isolation, zero horizontal overflow | [Browser](evidence/final-e2e.txt) |

<details>
<summary>Scenario coverage (V1–V11) &amp; worked pricing table</summary>

| Scenario | Verified coverage |
| --- | --- |
| V1 | Anonymous catalogue, normalized/invalid/unknown emails, EUR hiding of `gbp-only` in UI + `422 PRICE_UNAVAILABLE` on API, unsupported profiles, zero review writes. |
| V2 | All three worked baskets across review, creation, payment, history, detail, refund, and mailbox; half-penny rounding, duplicate aggregation, fractional percentages, zero price, overflow. |
| V3 | Coupon ownership, expiry, category restrictions, unrestricted & 100% codes, active reuse across all prior states. |
| V4 | Last-unit concurrency (1 winner, 1 `409 INSUFFICIENT_STOCK`), multi-line rollback, expiry release, zero restock on refund, partial/full backorders. |
| V5 | Price/coupon/stock drift (`409 REVIEW_CHANGED`), 8-digit order reference format (`/^\d{8}$/`), same-key creation races & lost reply replay, immutable snapshots. |
| V6 | Strict deadline boundary (`599,999` / `600,000` / `600,001 ms`), equality race with expiry, declines & retries, zero-total (`FREE100`) payment. |
| V7 | Browser-free expiry (measured ~1.0 s after deadline, ~28 ms after worker recovery), restarts inside/past window, competing workers, historical counts (`4/2 -> 5/3`). |
| V8 | Paused delivery (`OrderDetail.confirmation = pending` with `lastError`), restart & recovery (~29 ms isolated, ~9.2 s live Docker walkthrough), abandoned leases, stale acks, customer-scoped `GET /api/mailbox` & `/mailbox`. |
| V9 | Failed refund replay, lost successful refund reply, partial-refund rejection, competing refund keys, zero restock & unchanged completion count. |
| V10 | Descending date/reference history, empty state, customer switching with delayed old responses, identical `404` for foreign and missing references. |
| V11 | Complete browse -> checkout -> decline -> pay -> history -> mailbox -> refund journey at `360 px` and `1280 px` with `scrollWidth <= innerWidth` on every screen. |

| Profile | Subtotal | Discount | Furniture / electronics VAT | VAT total | Payable |
| --- | --- | --- | --- | --- | --- |
| GB / GBP | £49.98 | £4.00 | £7.20 / £2.00 | £9.20 | £55.18 |
| IE / GBP | £49.98 | £4.00 | £8.28 / £2.30 | £10.58 | £56.56 |
| IE / EUR | €49.98 | €4.00 | €8.28 / €2.30 | €10.58 | €56.56 |

Environment versions: [evidence/versions.txt](evidence/versions.txt) · Live Compose walkthrough: [evidence/local-walkthrough.json](evidence/local-walkthrough.json).

</details>

---

## 5. Production Readiness & Limitations (§8.6)

- **Authentication & Identity:** Replace the demo `X-Customer-Email` selector with authenticated customer identity derived from a verified session/JWT on every lookup, replay, and mutation.
- **Scaling & Clocks:** Run stateless API replicas behind an HTTPS load balancer and scale expiry/delivery workers independently (leases and unique indexes already avoid process-local locks). Synchronize host clocks (NTP/PTP) with drift monitoring.
- **Database & Backups:** Replace the single local MongoDB node/volume with a managed HA replica set, majority write concern, restore-tested backups, and versioned index/schema migrations.
- **Real Payment & Email Providers:** Never hold a MongoDB transaction open across external HTTP calls. Use durable operation IDs, provider idempotency keys, verified/deduplicated webhooks, and late-authorization reversal for PSP calls. For email, add provider delivery keys, bounded max retry caps with a Dead-Letter Queue (DLQ) and alerting for hard bounces, and evolve from MongoDB outbox polling to a dedicated queue/broker (SQS, RabbitMQ, or BullMQ) under higher volume.
- **Observability & Frontend Delivery:** Serve a static production Vite bundle behind a CDN; add structured logs, tracing, rate limits, secret management, and alerts on transaction conflicts, expiry lag, outbox age, expired leases, and delivery failures.
- **Dependency Audit:** Zero production vulnerabilities ([production audit](evidence/npm-audit-production.json)); dev-only advisories exist only in Jest/coverage tooling ([full audit](evidence/npm-audit-final.json)).
- **Out of Scope:** Registration, customer/product admin CRUD, partial refunds, shipping/fulfilment, physical returns, and cloud deployment.

---

## 6. AI-Assisted Development (§4 & §8.7)

AI tools supported the full Spec-Driven Development workflow (GitHub Spec Kit) — from requirements gap analysis and technical design through implementation, UI polish, and automated test verification — with the engineer reviewing and approving all product policies and technical decisions.

| AI contribution | Concrete outcome | Verification |
| --- | --- | --- |
| Requirements gap analysis | Surfaced stock reservation timing, coupon reuse, and ownership scoping; owner approved all three policies. | [Approved decisions](specs/001-manage-orders/spec.md#approved-decisions), V3/V4/V9/V10 suites |
| GB/IE VAT lookup & exact math | Confirmed 20% GB / 23% IE standard rates, `BigInt` line rounding, and immutable snapshots. | [pricing.spec.ts](apps/api/test/unit/pricing.spec.ts), [saved-checkout.spec.ts](apps/api/test/integration/saved-checkout.spec.ts) |
| Edge-case & race design | Prompts on *"a payment arriving exactly at expiry"* and *"a refund retried after a lost response"* drove post-lock clock sampling and owned replay lookup. | [payment-deadline.spec.ts](apps/api/test/integration/payment-deadline.spec.ts), [refund-replay.spec.ts](apps/api/test/integration/refund-replay.spec.ts) |
| Implementation & review | Built API, worker, React UI, and caught post-implementation UX/observability gaps (out-of-stock/backorder controls, EUR hiding, `/mailbox` UI + API, 8-digit order references, E2E teardown race). | Unit (6/6), Integration (57/57), E2E (18/18) + [screenshots](#screenshots) |

<details>
<summary>Representative prompts used across specification, planning, implementation, and refinement</summary>

**1. Specification (`speckit-specify`)**

```text
$speckit-specify
Read Full-Stack Engineering Assessment.pdf, especially sections 6–7, and
create the Orders module feature specification. Cover catalogue browsing,
basket review, customer-owned coupons, pricing and VAT, order creation,
the ten-minute payment window, simulated payments and confirmation emails,
order history, and full refunds. Define user stories, edge cases, testable
requirements, and measurable acceptance criteria. Identify unclear business
rules and ask for decisions before treating them as approved. Keep technology
choices separate from product requirements.
```

**2. Implementation Plan (`speckit-plan`)**

```text
$speckit-plan
Use specs/001-manage-orders/spec.md and planning-inputs.md to create the
implementation plan. Use Node.js with TypeScript and NestJS, MongoDB,
React with Tailwind CSS, and Zustand where screens need shared client state.
Run the application locally with Docker Compose and persistent storage.
Keep payments, refunds, and email delivery simulated.

Define the architecture, data model, API contracts, transaction boundaries,
and verification approach. Explain stock reservation and release, retries
without duplicate orders or charges, browser-independent expiry, and durable
confirmation delivery after restart. Walk through competing orders for the
last unit, a payment arriving exactly at expiry, and a refund retried after
a lost response. Include desktop and phone acceptance checks, a quickstart,
and production-readiness notes. Keep cloud provisioning outside local scope.
```

**3. Implementation (`speckit-implement`)**

```text
$speckit-implement
Execute the tasks in specs/001-manage-orders/tasks.md using the approved
specification, implementation plan, data model, and API contract.
Build the NestJS API, independent expiry and confirmation worker, React UI,
and persistent MongoDB replica set using Docker Compose. Run the build, unit,
integration, and Playwright suites at 360 px and 1280 px, verify concurrency,
exact-deadline expiry, and worker recovery after restart, and record actual
results without claiming unperformed human verification.
```

**4. Review & Refinement**

- Audited the specs against the assessment PDF to catch simulated-email visibility, UI stock-cap/backorder clarity, EUR-unpriced item hiding, and human-friendly 8-digit numeric order references.
- Re-ran all automated suites (6 unit, 57 integration, 18 E2E) and captured fresh desktop/mobile screenshots.

</details>
