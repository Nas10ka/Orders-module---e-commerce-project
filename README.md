# Orders module

[Repository](https://github.com/Nas10ka/Orders-module---e-commerce-project) · [Approved specification](specs/001-manage-orders/spec.md) · [API contract](specs/001-manage-orders/contracts/openapi.yaml) · [Implementation tasks](specs/001-manage-orders/tasks.md)

An existing sample customer can browse, edit a basket, review server-calculated prices, reserve stock, pay, find saved orders and request a full refund. Payments, refunds and email are local simulations. The email selector scopes every order operation; it is a demo identity selector.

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

## §4. AI assistance and owner decisions

AI helped identify three gaps in the assessment: stock reservation timing, coupon reuse and order ownership. The owner approved all three on 2026-12-05: reserve stock on creation for ten minutes; allow an active coupon on every eligible order; scope order access to the selected sample customer. These decisions are recorded in the [approved decisions](specs/001-manage-orders/spec.md#approved-decisions).

The planning record documents a GB/IE VAT source lookup against [GOV.UK](https://www.gov.uk/vat-rates) and [Irish Revenue](https://www.revenue.ie/en/vat/vat-rates/search-vat-rates/current-vat-rates.aspx). This application implements the approved assessment rates, 20% and 23%, with currency selected independently from country. No new tax policy was inferred during implementation.

AI also drafted transaction boundaries, pricing assertions, application code and regression tests. The prompts “a payment arriving exactly at expiry” and “a refund retried after a lost response” became the executable V6 and V9 checks linked below. Automated verification and a live Compose walkthrough were executed by the coding agent. A separate human acceptance run has not been claimed.

### Prompts for the specification, plan, and implementation

The workflow used the assessment to define product behavior, resolved business gaps with the owner, and then translated the approved specification into a technical plan. The following prompts reconstruct that workflow from the saved artifacts; they are reusable examples, not verbatim copies of the original conversation.

**1. Create the specification with `speckit-specify`.**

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

The owner approved stock reservation at order creation, active coupon reuse across eligible orders, and order access scoped to the selected sample customer. The resulting [specification](specs/001-manage-orders/spec.md) records those decisions. The [planning inputs](specs/001-manage-orders/planning-inputs.md) record the stack and submission requirements.

**2. Create the implementation plan with `speckit-plan`.**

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

Planning produced the [implementation plan](specs/001-manage-orders/plan.md), [research decisions](specs/001-manage-orders/research.md), [data model](specs/001-manage-orders/data-model.md), [API contract](specs/001-manage-orders/contracts/openapi.yaml), and [validation quickstart](specs/001-manage-orders/quickstart.md). These artifacts then informed the [implementation tasks](specs/001-manage-orders/tasks.md).

**3. Implement the tasks with `speckit-implement`.**

```text
$speckit-implement
Execute the tasks in specs/001-manage-orders/tasks.md using the approved
specification, implementation plan, data model, and API contract. Check
prerequisites and checklist status first. Follow task dependencies and mark
implementation tasks complete only after their work and verification pass.

Build the NestJS API, independent expiry and confirmation worker, React UI,
and persistent MongoDB replica set using the planned Docker Compose setup.
Preserve the approved pricing, stock, coupon, ownership, payment deadline,
and refund rules. Keep payment, refund, and email integrations simulated.
Make repeated initialization preserve existing orders and stock changes.

Run the build, unit tests, integration tests against a real MongoDB replica
set, and browser journeys at 360 px and 1280 px. Verify concurrency, retries,
exact-deadline payment rejection, and worker recovery after restart. Fix
failures before reporting completion. Record actual results and evidence,
document startup and sample data in README.md, and report remaining limits
without claiming unperformed human verification or production deployment.
```

The resulting implementation and recorded verification are described in [§8.5](#85-executed-validation) and [§8.7](#87-concrete-ai-examples-and-human-verification).

## §8.1. Prerequisites and startup

See [HOWTORUN.md](HOWTORUN.md) for the `run-local.sh` quick start, complete manual local startup steps, sample customer walkthrough, and troubleshooting.

Use Docker with Compose v2 or newer. Host Node.js is optional; containers provide Node.js 24, MongoDB 8.0 and the Chromium version locked to Playwright. Optional walkthrough tools: a POSIX shell, `curl` supporting `--json`, `jq` and `uuidgen`.

Run the launcher from the repository root:

```sh
./run-local.sh
```

The launcher installs locked npm dependencies inside Docker, builds the applications, initializes MongoDB without overwriting existing data, and waits for all services to become healthy. It then prints **http://localhost:5173** and the sample customer email. No host Node.js or npm installation is needed. Docker must be installed and running. You can rerun the script safely, including from another directory using its absolute path.

The equivalent manual commands are:

```sh
docker compose build
docker compose up -d mongo
docker compose run --rm init
docker compose up -d --wait api worker web
```

Open **http://localhost:5173**. The API is **http://localhost:3000/api**; `GET /api/health` checks database readiness. Both published ports bind to loopback. The web server proxies `/api` to the API. The worker is a separate process; expiry and delivery continue with all browsers closed.

Initialization creates `rs0`, waits for its primary, creates ordinary deadline and unique idempotency indexes, then inserts missing fixtures. Run `docker compose run --rm init` again safely: it does not reset stock, counters, orders, attempts or pending jobs. This was verified with live data and in an isolated integration test.

Stop the services while retaining data:

```sh
docker compose down
```

The named `orders-data` volume persists. The Compose resource is prefixed by the project name. Startup reuses it. `docker compose down -v` deletes that volume and all local records; it is not part of normal shutdown.

For optional host development, install Node.js 24, run `npm ci` and `npm run build`, and configure a reachable initialized replica set using `MONGODB_URI`. The default Compose MongoDB endpoint is private to its network. Use the verified container commands above without changing host networking.

## §8.2. Configuration and sample data

| Setting | Default / purpose |
| --- | --- |
| `MONGODB_URI` | Compose supplies `mongodb://mongo:27017/orders?replicaSet=rs0`. |
| `MAILBOX_MODE` | Worker uses `deliver`; set `paused` to simulate delivery failure. Recreate the worker to apply changes. |
| `PORT` | API defaults to 3000. |
| `API_PROXY` | Web uses `http://api:3000` inside Compose. Vite defaults to `http://localhost:3000` for host development. |
| `FIXTURES_DIR` | Optional init-only directory containing `customers.json` and `products.json`; defaults to `fixtures/`. |
| `MONGODB_DATABASE` | Test harness override; normal app uses the URI database. |

`.env.example` documents the local defaults. Keep real credentials out of source control. All bundled records are fictional; the assessment supplied structures rather than source records. Original records can be mounted into init using `-v /absolute/records:/records:ro -e FIXTURES_DIR=/records`. Source `id` maps to string `_id`; coupon percentages import as exact BSON Decimal128 values. Seeds use insert-only upserts.

| Email | Country / currency | Completed / abandoned at first seed | Coupons |
| --- | --- | --- | --- |
| `alex@example.test` | GB / GBP | 4 / 2 | FURN10, ALL10, FREE100, expired OLD10, ALEX5 |
| `bea@example.test` | IE / GBP | 0 / 0 | Own FURN10 |
| `cara@example.test` | IE / EUR | 0 / 0 | Own FURN10 |
| `empty@example.test` | GB / GBP | 0 / 0 | None |

FURN10 discounts furniture 10%; ALL10 discounts every category 10%; FREE100 discounts every category 100%; ALEX5 discounts electronics 5%. Codes are owned, case-sensitive and trimmed. Email matching trims and case-folds.

| Product ID | Category | GBP / EUR minor units | Available | Backorders |
| --- | --- | --- | ---: | --- |
| `chair` | furniture | 1999 / 1999 | 30 | No |
| `radio` | electronics | 1000 / 1000 | 20 | No |
| `lamp` | electronics | 1000 / 1000 | 1 | No |
| `shelf` | furniture | 1200 / 1200 | 1 | Yes |
| `token` | none | 5 / 5 | 20 | No |
| `gbp-only` | none | 350 / missing | 2 | No |

Prices exclude VAT. Products without a price in the selected customer's currency are hidden in the catalogue UI and rejected on the API (`422 PRICE_UNAVAILABLE`); a listed zero is valid. Stock and counters change after use, so first-seed quantities are not reset on restart.

### API example and interrupted responses

Every order route requires `X-Customer-Email`. Every mutation requires `Idempotency-Key`. Catalogue browsing can be anonymous. Review is read-only and does not require a key.

```sh
api=http://localhost:3000/api
customer=alex@example.test
basket='{"items":[{"productId":"chair","quantity":2},{"productId":"radio","quantity":1}],"couponCode":"FURN10"}'
review=$(curl -fsS -H "X-Customer-Email: $customer" --json "$basket" "$api/order-reviews")
printf '%s\n' "$review" | jq '.checkout | {subtotalMinor,discountMinor,vatMinor,totalMinor}'
token=$(printf '%s' "$review" | jq -er '.reviewToken')
placement=$(jq -cn --argjson basket "$basket" --arg token "$token" '$basket + {reviewToken:$token}')
create_key=$(uuidgen)
order=$(curl -fsS -H "X-Customer-Email: $customer" -H "Idempotency-Key: $create_key" --json "$placement" "$api/orders")
ref=$(printf '%s' "$order" | jq -er '.reference')
```

Expect subtotal 4998, discount 400, VAT 920 and total 5518. Creation returns 201; replay returns 200 with the same reference and fixed deadline. Preserve the exact body and key after a network loss or `503 RETRY_SAME_KEY`. Use a fresh key for a changed intent. A changed valid review returns `409 REVIEW_CHANGED` with a replacement review for explicit confirmation.

Pause delivery, then pay:

```sh
MAILBOX_MODE=paused docker compose up -d --no-deps --force-recreate --wait worker
pay_key=$(uuidgen)
curl -fsS -H "X-Customer-Email: $customer" -H "Idempotency-Key: $pay_key" --json '{"simulate":"success"}' "$api/orders/$ref/payments" | jq .
curl -fsS -H "X-Customer-Email: $customer" "$api/orders/$ref" | jq '{orderStatus,paymentStatus,payment}'
docker compose exec -T -e ORDER_REF="$ref" mongo mongosh --quiet orders --eval 'db.mailbox.countDocuments({_id:process.env.ORDER_REF})'
```

The order is paid while mailbox count is zero. Payment declines use `{"simulate":"decline"}` and permit a fresh-key retry before the original deadline. FREE100 orders follow the same flow at zero.

Restart, resume and inspect delivery (via HTTP `/api/mailbox`, the web UI at `/mailbox`, or MongoDB):

```sh
docker compose restart api worker
MAILBOX_MODE=deliver docker compose up -d --no-deps --force-recreate --wait worker
curl -fsS -H "X-Customer-Email: $customer" "$api/mailbox" | jq '.receipts'
docker compose exec -T -e ORDER_REF="$ref" mongo mongosh --quiet orders --eval 'db.mailbox.find({_id:process.env.ORDER_REF}).toArray()'
```

Delivery retries automatically; allow up to 60 seconds after recovery. The order detail page (`/orders/:reference`) also displays read-only confirmation delivery status (`pending` / `delivered`, attempt count, and last delivery issue) without blocking payment completion, and the receipt remains due even if the order is refunded first.

Discard the first refund response, then replay it:

```sh
refund_key=$(uuidgen)
curl -fsS -o /dev/null -H "X-Customer-Email: $customer" -H "Idempotency-Key: $refund_key" --json '{"simulate":"success"}' "$api/orders/$ref/refunds"
curl -fsS -H "X-Customer-Email: $customer" -H "Idempotency-Key: $refund_key" --json '{"simulate":"success"}' "$api/orders/$ref/refunds" | jq '{id,paymentId,amountMinor,currency}'
curl -fsS -H "X-Customer-Email: $customer" "$api/orders" | jq '.orders'
```

Expect the same refund ID linked to the original GBP 5518 payment. Refund failure uses `{"simulate":"fail"}`. Amount/currency fields and partial refunds are rejected. A refund never restocks goods or reduces historical completion counts.

The repeatable live verifier is [scripts/verify-local.cjs](scripts/verify-local.cjs). Its phases are `prepare`, `verify-init`, `pay-paused`, `mark-recovery` and `verify-delivery`. Run them through `docker compose run --rm checks node scripts/verify-local.cjs PHASE`, with initialization, pause/restart/resume commands between phases as above. Its evidence file records the actual reference, charge, refund and recovered receipt.

## §8.3. Architecture

```mermaid
flowchart LR
  browser["Browser: React, Tailwind, Zustand"] -->|"HTTP JSON + selected email"| api["NestJS HTTP API"]
  api -->|"local success / decline / failure"| simulator["Financial simulators"]
  api -->|"atomic inventory, order, attempt and counter transitions"| db[("MongoDB rs0")]
  api -->|"same payment commit"| outbox["Confirmation outbox in MongoDB"]
  worker["Independent NestJS worker"] -->|"scan deadlines; release held units"| db
  worker -->|"claim due jobs with leases"| outbox
  outbox -->|"immutable paid payload"| worker
  worker -->|"majority insert once per order"| mailbox["Persistent simulated mailbox"]
  worker -->|"token-guarded acknowledgement"| outbox
```

Proposed production responsibilities:

```mermaid
flowchart LR
  customer["Customer browser"] -->|"assets"| cdn["CDN"]
  customer -->|"authenticated HTTPS"| lb["Load balancer"] --> apis["Stateless API replicas"]
  apis -->|"transactions + durable operation IDs"| storage[("HA MongoDB + tested backups")]
  apis -->|"provider idempotency keys"| psp["Payment / refund provider"]
  psp -->|"verified callbacks"| apis
  workers["Independent expiry / delivery workers"] <-->|"deadlines, outbox, leases"| storage
  workers -->|"delivery key + saved payload"| email["Email provider"] --> inbox["Customer inbox"]
  apis -.-> observability["Logs, metrics, alerts"]
  workers -.-> observability
```

## §8.4. Design choices

NestJS supplies separate HTTP and worker contexts with shared domain services. MongoDB's native driver makes sessions and transaction boundaries explicit. A single-node replica set provides real multi-document transactions locally without extra services. React/Tailwind support stacked phone layouts; Zustand shares the editable basket across catalogue and checkout. The per-tab draft retains exact pending bodies and keys, clears owned state on customer switches and discards late responses from a previous selection.

Pricing aggregates product IDs before stock checks and rounding. BigInt arithmetic and exact decimal percentage ratios calculate line discounts, then VAT on discounted lines, using half-up rounding. Safe-integer checks precede writes. The customer profile chooses listed currency; country chooses VAT. No currency conversion occurs.

A versioned deterministic review digest covers owner, normalized request and the entire visible checkout. Creation locks customer/coupon and sorted product revisions, reprices under those locks and commits held stock with the order. Snapshot/majority transactions retry full decisions on transient conflicts, retry uncertain commits and resolve owned saved results. Unique indexes protect creation keys and successful financial attempts across instances.

Each lifecycle transition locks the order and samples the injectable UTC clock after locking. Payment requires `now < expiresAt`; equality expires unpaid orders and commits release before returning the rejection. A fixed 600,000 ms window survives declines and restarts. The worker scans ordinary indexes every second and reconciles overdue orders without browser requests. TTL deletion would lose history and cannot release stock or update counters.

Creation deducts held units once. Payment changes their lifecycle to consumed without another deduction. Expiry restores only those held units. Full refunds preserve sold stock. Active coupons remain reusable. Completed/abandoned counts are historical events, incremented once on successful payment/unpaid expiry respectively.

Payment and its immutable confirmation obligation share a commit. Delivery happens outside the transaction through ten-second leases and token-guarded acknowledgements. Retry delays are 1, 2, 4 and at most 8 seconds. Mailbox insert-only upserts keyed by order reference make crashes before or after acknowledgement safe. A delayed receipt uses the saved recipient and checkout even after profile edits or refund.

## §8.5. Executed validation

Validation date: **2026-12-06, Europe/Kiev**. Versions: Node.js **24.23.0**, npm **11.21.3**, MongoDB **8.0.38**, NestJS **11.2.12**, MongoDB driver **6.21.0**, React **19.2.0**, Vite **7.3.8**, Tailwind **4.1.17**, Zustand **5.0.8**, TypeScript **5.9.3**, Jest **30.5.2**, Playwright **1.58.2** with Chromium **145.0.7632.6**. Docker **29.9.2**, Compose **5.6.1** ran on the host. [Recorded versions](evidence/versions.txt)

```sh
docker compose run --rm checks npm run test:unit
docker compose run --rm checks npm run test:integration
docker compose run --rm checks npm run test:e2e
```

| Command | Observed result | Log |
| --- | --- | --- |
| `docker compose build` | API and web strict TypeScript builds passed; all five application/checks images built. | [Build](evidence/compose-build-final.txt) |
| `docker compose run --rm checks npm run test:unit` | **6 / 6 passed**, 1 suite, 1.583 s. | [Unit](evidence/final-unit.txt) |
| `docker compose run --rm checks npm run test:integration` | **56 / 56 passed**, 15 suites, 15.799 s. | [Integration](evidence/final-integration.txt) |
| `docker compose run --rm checks npm run test:e2e` | **8 / 8 passed**, four journeys at each width, 15.2 s. | [Browser](evidence/final-e2e.txt) |

Final measured expiry persistence was **1,006 ms** after the controlled deadline and **28 ms** after worker recovery, both within five seconds. Recovered delivery took **29 ms** in the isolated worker test. The separate live process/recreation measurement was **9,213 ms**, within 60 seconds. Last-unit races produced one creation and one conflict; payment/refund replay checks produced one successful charge and one successful full refund per order. There were **zero failures in the final runs**. Expected 400/404/409/422 and aborted-response browser console lines come from deliberate rejection/fault cases.

The final Compose API, worker, web and MongoDB services passed readiness checks. Chromium also rendered the actual running web catalogue through its proxy. [Live web smoke](evidence/live-web-smoke.txt) · [Live catalogue](evidence/live-catalogue.png) · [Readiness](evidence/compose-final-start.txt)

The Spec Kit PowerShell prerequisite command could not run because the host lacks `pwsh`. Its required file/feature checks were reproduced directly against the resolved absolute feature directory; the 16-item checklist passed. No pre/post implementation extension hooks were registered.

Integration tests use fresh databases on the real `rs0`, real Nest HTTP contexts, independent API clients and direct database inspection. Clock overrides and fault injection exist only in the test harness. Tests advance the app clock to deadlines; wall-clock measurements cover worker persistence after that deadline/recovery. The suite does not wait ten real minutes for each case. Playwright uses isolated API databases at exactly 360 px and 1280 px CSS widths. Tests exercise visible controls and assert no horizontal overflow at each full-journey stage.

| Scenario | Executed evidence |
| --- | --- |
| V1 | Anonymous catalogue, normalized/missing/malformed/unknown email, unsupported profiles, invalid quantities, unknown products, absent prices and zero review writes. Browser corrections retain items. |
| V2 | Three worked baskets survive review, create, payment, history, detail, refund and mailbox. Half-penny rounding, duplicate aggregation, fractional percentages, zero prices and overflow are checked. |
| V3 | Coupon ownership, expiry, category restrictions, unrestricted/100% codes and active reuse after unpaid, confirmed, expired and refunded purchases. |
| V4 | Last-unit contention yields one order, one hold and one stock conflict. Losing multi-line baskets roll back. Expiry releases one lamp; payment/refund releases none. Partial/whole backorders release held units only. |
| V5 | Price, coupon and allocation changes require a new accepted review. Same-key races/lost replies preserve reference, snapshot and deadline. Lost commit acknowledgement and unresolved-outcome retry are tested. |
| V6 | Decisions at 599,999 / 600,000 / 600,001 ms yield success / expired / expired. Equality races and transient retries across expiry cannot charge late. Declines and zero totals follow the same lifecycle. |
| V7 | Browser-free expiry, restart within the window, recovery after deadline and competing workers preserve the deadline and release/count once. Historical counters remain 5 / 3 after replay and refund. |
| V8 | Paused delivery leaves a paid order with a durable job. Restart, abandoned leases before/after mailbox write and stale acknowledgements yield one original receipt. Refund before recovery preserves receipt payload. |
| V9 | Failed refunds replay exactly; a lost successful response returns the same linked full refund. Competing keys cannot refund twice; stock and historical counts remain intact. |
| V10 | Stable date/reference descending history, empty/expired/refunded rows, saved details, owner switching with a delayed old response and identical foreign/missing-reference rejections. |
| V11 | Complete browse/edit/correct/review/place/decline/pay/history/refund journey passes at both widths, with £4.00 discount, 20% VAT, £9.20 VAT, £55.18 paid and £55.18 refunded visible. |

Worked results:

| Profile | Subtotal | Discount | Furniture / electronics VAT | VAT total | Payable |
| --- | --- | --- | --- | --- | --- |
| GB / GBP | £49.98 | £4.00 | £7.20 / £2.00 | £9.20 | £55.18 |
| IE / GBP | £49.98 | £4.00 | £8.28 / £2.30 | £10.58 | £56.56 |
| IE / EUR | €49.98 | €4.00 | €8.28 / €2.30 | €10.58 | €56.56 |

The live persistent-volume walkthrough also passed repeat initialization with live data, paused payment, lost refund reply, API/worker restart and mailbox inspection. One receipt arrived **9,213 ms** after delivery recovery began, including worker recreation, against the 60-second target. [Live evidence](evidence/local-walkthrough.json)

Early runs caught test-harness root-path/decorator/proxy issues, a review-test race, and missing selected-email persistence on reload. These were fixed and the final suites rerun. The final review also added unknown-email correction, a real £55.18 last-lamp basket and an independent second Nest API client. Earlier failures remain visible in the evidence logs; final result links identify the completed runs.

## §8.6. Production readiness and limits

The email selector trusts anyone who knows a sample address. Production must derive the stable customer ID from authenticated identity and apply that owner to every lookup, key replay and command. Replace sample identities and local financial simulations before processing real customers or money. Registration, management screens, deployment, physical returns, fulfilment and partial refunds are outside this assessment.

Concurrent API instances share transaction guards and unique indexes; no process-local mutex decides stock or money. Scale expiry and delivery workers independently. Leases allow another worker to resume abandoned work. Synchronize clocks across API and worker hosts, set a drift budget and monitor deadline lag; the five-second acceptance target was measured on local sample workloads.

Monitor transaction conflict/retry counts, unresolved commit outcomes, oldest unpaid deadline, expiry lag, outbox age, expired leases, delivery attempts/failures and mailbox identity mismatches. Add structured tracing, bounded operational alerts and workload/capacity testing before production. The one-second scans and batches of 100 are suitable for the demonstrated workload.

Use highly available MongoDB storage, durable majority writes, restore-tested backups, explicit recovery objectives and planned schema/index migrations. The single local node and named volume survive process/container restarts but cannot survive losing that volume or its host.

Real payment calls cannot share a MongoDB commit. Persist durable operation IDs, send provider idempotency keys, verify and deduplicate callbacks, and reconcile unknown or late outcomes. Reconcile deadline races with provider authorization/capture semantics; reverse late authorizations where supported. Record the original charge and linked full refund rather than trusting client amounts.

Real email requires provider delivery keys, retained provider message IDs, bounded max retry limits with a dead-letter queue (DLQ) and alerting for permanently undeliverable addresses (hard bounces), and reconciliation of uncertain sends. At higher workloads, evolve from MongoDB outbox polling to a dedicated message broker or delayed queue (e.g., SQS, RabbitMQ, or BullMQ) fed by the outbox. The one-visible-receipt guarantee here is end-to-end for the persistent simulated mailbox. A provider without idempotent delivery may send duplicates after an ambiguous acknowledgement.

Serve a production Vite build behind a CDN/HTTPS gateway; the Compose Vite server is for local review. Add request limits, rate controls, authentication, secret management and production logging policies. No production deployment or live external provider integration is included.

Final dependency audit found **zero production vulnerabilities**. Eighteen moderate advisories remain in development-only Jest/coverage tooling through glob/minimatch; do not deploy the checks image as a production runtime. The final test run validates the locked versions; breaking test-tool substitutions were not applied blindly. [Production audit](evidence/npm-audit-production.json) · [Full dependency audit](evidence/npm-audit-final.json)

## §8.7. Concrete AI examples and human verification

| AI contribution | Concrete outcome | Verification |
| --- | --- | --- |
| Stock/coupon/ownership gap analysis | Three owner-approved policies encoded in transactions and scoped queries. | [Decisions](specs/001-manage-orders/spec.md#approved-decisions), V3/V4/V9/V10 suites. |
| GB/IE VAT lookup and worked arithmetic | Country-specific VAT, profile-selected currency, exact line rounding and saved checkout. | [Pricing tests](apps/api/test/unit/pricing.spec.ts), [saved checkout tests](apps/api/test/integration/saved-checkout.spec.ts). |
| “a payment arriving exactly at expiry” | Clock sampled after write lock; equality commits expiry. | [V6 deadline tests](apps/api/test/integration/payment-deadline.spec.ts), final integration results. |
| “a refund retried after a lost response” | Owned key replay precedes terminal-state rejection; original full charge governs refund. | [V9 refund tests](apps/api/test/integration/refund-replay.spec.ts), live walkthrough record. |
| Implementation and browser debugging | Test-first story assertions, real-replica-set transactions, durable outbox and responsive journey. | Final suite logs and [360 px screenshot](evidence/refunded-phone-360.png) / [1280 px screenshot](evidence/refunded-desktop-1280.png). |

The owner supplied the approved behavior, stack and acceptance targets. The coding agent ran the recorded commands, inspected database outcomes and visually inspected the phone result. A human reviewer can repeat the three commands in §8.5 and the walkthrough in §8.2. Human review/sign-off remains a submission activity; no unperformed human test is presented as evidence.
