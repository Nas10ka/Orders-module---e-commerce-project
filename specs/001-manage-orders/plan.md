# Implementation plan for the Orders module

**Branch** `master` · **Design completed** 2026-12-06 · **Design stage** Phase 1  
**Inputs** [Approved product specification](spec.md) · [Technical constraints and assessment deliverables](planning-inputs.md)

## Summary

A customer selects their sample email, reviews a server-priced basket, and places an order. Creation reserves the available units for ten minutes. Payment consumes the reservation. Unpaid expiry releases it. A full refund returns the original payment amount and leaves stock as sold. A customer may reuse an active coupon on every eligible order. Their selected email scopes history, details, payment and refund.

One local MongoDB replica set holds the inventory, orders, financial records and confirmation work. NestJS commits each business transition once. A worker expires orders and delivers receipts even with every browser closed. The three race walkthroughs below define what a reviewer should observe.

## Technical context

| Area | Design |
| --- | --- |
| Runtime and persistence | Node.js 24 LTS, TypeScript in strict mode, NestJS, native MongoDB Node.js driver and MongoDB 8.0 running as replica set `rs0`. Pin compatible packages in the implementation lockfile. |
| Frontend | React with Vite and Tailwind CSS. Separate catalogue and checkout routes both edit quantities. A small Zustand store shares their draft and selected email. NestJS owns prices, availability, deadlines and financial status. |
| Local platform | Docker Compose on a developer machine. One HTTP API, one worker, one web app and a named MongoDB volume. Payment, refunds and email delivery are simulated. Fictional GB/IE customers use GBP or EUR independently of country. |
| Verification | Jest for pricing and lifecycle tests, Supertest against the Nest API and a real replica set for concurrency/recovery, and Playwright for the desktop and phone journeys. |
| Acceptance targets | Payment eligibility ends at exactly 600,000 ms. Persist unpaid expiry within 5 s of the deadline or recovery. Deliver one receipt within 60 s of recovery. Validate checkout at 360 px and 1280 px. |
| Scale and limits | The assessment runs on one machine with sample data. Run competing requests and multiple worker instances against the same database. A single database node demonstrates restart recovery and cannot survive loss of its volume. |

## Constitution check

**Before Phase 0.** The repository constitution contains template placeholders and has no ratified principles. The approved specification and planning inputs supply the applicable constraints. Planning can proceed. [Repository constitution](../../.specify/memory/constitution.md)

**After Phase 1.** The API contract scopes each order operation, the data model ties stock, money and counts to guarded transitions, and the quickstart exercises all 18 acceptance IDs. The deployment diagram marks proposed production components separately. The design requires no change to the approved policies or assessment scope.

## Project structure

| Location | Responsibility |
| --- | --- |
| `specs/001-manage-orders/` | Approved inputs, this plan, decision record, data model, HTTP contract and validation guide. [Research](research.md) · [Data model](data-model.md) · [OpenAPI](contracts/openapi.yaml) · [Quickstart](quickstart.md) |
| `apps/api/src/` (planned) | Nest HTTP entry point and a standalone worker entry point. Customer/catalogue reads, checkout pricing, order transitions, simulated financial attempts and confirmation delivery share domain code. |
| `apps/web/src/` | Catalogue, checkout review, order history, order detail (with payment/refund actions and confirmation email status) and customer-scoped simulated mailbox (`/mailbox`). |
| `apps/api/test/`, `tests/e2e/` (planned) | Unit, HTTP/replica-set integration and Playwright suites. |
| `compose.yaml`, `fixtures/`, `README.md` (implementation handoff) | Local startup, replica-set bootstrap, repeatable assessment data and submission instructions. |

## Architecture and data flow

The local diagram identifies the three simulations. The production diagram shows where the same responsibilities would run and which external systems would be added.

```mermaid
flowchart TB
  subgraph local["Local assessment"]
    direction LR
    web["Browser · React, Tailwind and draft store"]
    api["NestJS HTTP API · review and order transitions"]
    sim["Simulated payment and refund decisions"]
    db[("MongoDB rs0 · catalogue, orders, attempts and outbox")]
    worker["NestJS worker · expiry and delivery loops"]
    box["Simulated mailbox · MongoDB collection"]
    web -->|"HTTP JSON + selected email"| api
    api -->|"requested outcome"| sim
    sim -->|"success, decline or failure"| api
    api -->|"scoped reads and atomic writes"| db
    worker -->|"scan deadlines, release holds, lease and acknowledge jobs"| db
    db -->|"due orders and saved receipt payloads"| worker
    worker -->|"insert once per order"| box
  end
  subgraph production["Proposed production components"]
    direction LR
    browser["Customer browser"]
    cdn["CDN · React assets"]
    lb["HTTPS load balancer"]
    servers["Stateless NestJS API replicas"]
    store[("Managed MongoDB replica set + backups")]
    workers["Independent expiry and delivery workers"]
    pay["Payment and refund provider"]
    mail["Email provider"]
    ops["Logs, metrics and alerts"]
    cdn -->|"serves checkout"| browser
    browser -->|"scoped API calls"| lb --> servers
    servers -->|"transactions and outbox"| store
    servers -->|"idempotent financial commands"| pay
    pay -->|"signed outcome webhooks"| lb
    store -->|"deadlines and durable jobs"| workers
    workers -->|"guarded transitions and job results"| store
    workers -->|"receipt with delivery key"| mail
    mail -->|"confirmation"| inbox["Customer inbox"]
    servers -.-> ops
    workers -.-> ops
  end
```

The local financial simulator computes an outcome. Its only durable monetary effect is the attempt recorded by the API. The local mailbox stores the delivered receipt independently of the outbox acknowledgement. Customers see a confirmed order as soon as the payment transaction commits.

### Writes that must succeed together

| Event | One MongoDB commit |
| --- | --- |
| Place order | Recheck the accepted review against locked customer, coupon and product data. Decrement available stock by each line's held quantity. Insert the snapshot, creation key, deadline and reservation quantities on one order. Any invalid line rolls back the whole basket. |
| Decline payment | Record the declined attempt and update the order's last payment attempt. Keep the reservation and original deadline. |
| Accept payment | Record one successful simulated charge, mark the order confirmed and its hold consumed, increment the customer's completed count and insert the pending receipt. Consuming a hold requires no further stock deduction. |
| Expire unpaid order | Mark the order expired, add only its held units back to products, and increment the customer's abandoned count. Competing expiry attempts must win the same unpaid-state guard. |
| Simulate full refund | On success, record the refund against the charge and mark the order refunded. On failure, record the failed attempt and retain paid status. The original charge, available stock and both counters retain their values. |

The delivery worker claims a job, writes the mailbox receipt, then acknowledges the claim. These are deliberately separate durable operations. A unique receipt key makes a retry safe at either crash boundary. [Transaction guards, indexes and delivery protocol](data-model.md#confirmation-delivery)

### Three requests under contention

1. **Two customers order the last unit.** Alex and Bea each review one non-backorderable lamp showing one unit available. Alex's creation wins the product write and commits one hold. Bea's transaction retries against zero available, returns `409 INSUFFICIENT_STOCK` and commits no order or partial line. If Alex expires, precisely one lamp returns and Bea can review and order it. If Alex pays and then receives a refund, zero lamps return.
2. **Payment arrives exactly at expiry.** An order created at 12:00:00.000 UTC expires at 12:10:00.000. The API samples its clock after locking the order. At 12:09:59.999 a success can commit. At 12:10:00.000 the expiry transition wins, whether the API or worker finds it first. The API returns `409 ORDER_EXPIRED` after expiry commits. A write-conflict retry samples time again. A lost acknowledgement for an already committed payment returns the saved result on replay.
3. **The refund response is lost.** Alex requests a full refund of a GBP 5518 charge. The refund and terminal status commit but the response disappears. Retrying the same key as Alex returns the original refund ID and GBP 5518. A different key finds the order already refunded. Bea receives the same 404 as for an unknown reference. There is still one charge, one refund, zero restocked units and one historical completion.

### Customer journey

The catalogue exposes descriptions, categories, listed prices and availability. Once a customer is selected, the catalogue hides products missing a price in that customer's currency (while anonymous browsing shows all listed products and the API still enforces `422 PRICE_UNAVAILABLE`). For non-backorderable items, quantity controls disable increasing beyond available stock (and disable all controls at zero stock) while backorderable items remain selectable and `Decrease` stays enabled whenever a basket already holds units. Checkout disables `Review order` and `Place order` when the basket is empty, contains an item unavailable in the customer's currency, or exceeds current non-backorderable stock, highlighting affected items inline. Review aggregates duplicate products and shows each discount, VAT rate, tax and total in the customer's currency. A correction retains the basket. If placement recalculates a different valid review, the UI presents it for another explicit confirmation. Disable repeat submits while a request is in flight and retain its key for ambiguous replies. Each created order receives a unique 8-digit numeric reference (`10000000`–`99999999`).

Order detail shows the saved breakdown, original charge, latest payment attempt, refund, read-only confirmation email delivery status (polling quietly every two seconds while `pending`, and linking to `/mailbox` once `delivered`) and available actions. The `/mailbox` view lists delivered confirmation emails scoped to the selected customer via `GET /api/mailbox`. A decline offers retry until the same deadline. The countdown is informational. On an email switch, clear the prior draft, displayed order data and pending UI results before loading the new customer's history or mailbox. On phones, stack item amounts, totals and full-width actions. Use columns at desktop widths.

## Validation traceability

Each scenario includes a test method and an observable result in the quickstart. The suite uses the production order services with a test clock and isolated data.

| Requirement | Validation scenario |
| --- | --- |
| FR-001 | [V1](quickstart.md#v1-catalogue-and-customer) checks catalogue fields, email normalization, known and unknown profiles. |
| FR-002 | [V1](quickstart.md#v1-catalogue-and-customer) rejects invalid quantities, missing currency prices and unsupported profiles. |
| FR-003 | [V4](quickstart.md#v4-competing-reservations) covers the last unit, all-or-nothing placement and partial backorders. |
| FR-004 | [V3](quickstart.md#v3-coupon-eligibility-and-reuse) checks ownership, expiry, categories and reuse across every prior status. |
| FR-005 | [V2](quickstart.md#v2-worked-prices-and-rounding) checks per-line discount, VAT, aggregation, rounding and review. |
| FR-006 | [V5](quickstart.md#v5-reviewed-and-saved-orders) proves reconfirmation, replay and immutable customer, price and deadline snapshots. |
| FR-007 | [V6](quickstart.md#v6-payments-and-deadlines) tests decline/retry, zero totals, duplicates and boundary races. |
| FR-008 | [V7](quickstart.md#v7-browser-closed-and-restart) measures autonomous expiry, stock release, retained history and recovery. |
| FR-009 | [V8](quickstart.md#v8-delivery-outage-and-restart) interrupts delivery and acknowledgement and checks one visible receipt. |
| FR-010 | [V9](quickstart.md#v9-full-refunds-and-lost-responses) covers failures, partial requests, repeated full refunds and stock after refund. |
| FR-011 | [V10](quickstart.md#v10-scoped-history-and-actions) tests sorting, empty history and foreign references for all three detail/payment/refund operations. |
| FR-012 | [V7](quickstart.md#v7-browser-closed-and-restart) and [V9](quickstart.md#v9-full-refunds-and-lost-responses) check seeded counts across transitions and retries. |
| FR-013 | [V11](quickstart.md#v11-phone-and-desktop-checkout) exercises the customer journey on phone and desktop. |
| SC-001 | [V2](quickstart.md#v2-worked-prices-and-rounding) compares all three worked examples across review, saved order, history and receipt, plus the half-penny case. |
| SC-002 | [V6](quickstart.md#v6-payments-and-deadlines) and [V7](quickstart.md#v7-browser-closed-and-restart) check zero late successes and the five-second expiry target. |
| SC-003 | [V8](quickstart.md#v8-delivery-outage-and-restart) confirms payment while paused and one receipt within 60 seconds of recovery. |
| SC-004 | [V4](quickstart.md#v4-competing-reservations), [V5](quickstart.md#v5-reviewed-and-saved-orders), [V6](quickstart.md#v6-payments-and-deadlines), [V7](quickstart.md#v7-browser-closed-and-restart) and [V9](quickstart.md#v9-full-refunds-and-lost-responses) count orders, allocations, charges, counters and refunds after replay. |
| SC-005 | [V11](quickstart.md#v11-phone-and-desktop-checkout) completes checkout and refund at both exact widths and checks overflow and amount visibility. |

## Assessment handoff and production considerations

| Assessment evidence | Where it comes from |
| --- | --- |
| §§8.1–8.2 Repository and local run | The implementation README should publish the verified setup, sample data and commands from the quickstart. [Repository](https://github.com/Nas10ka/Orders-module---e-commerce-project) · [Quickstart](quickstart.md) |
| §§8.3–8.4 Architecture, choices and limitations | The diagram distinguishes local simulations from production services. The research record gives reasons and alternatives. [Design decisions](research.md) |
| §8.5 Automated tests | Run the mapped suites on the implemented app. Record actual commands and outcomes in the submission. [Validation scenarios](quickstart.md) |
| §8.6 Production readiness | Scale HTTP replicas independently of workers. Keep unique keys and guarded transitions across instances. Use a highly available database, recovery-tested backups and synchronized clocks. Monitor transaction conflicts, oldest unpaid deadline, outbox age, expired leases and delivery failures. |
| §4 and §8.7 AI assistance | The specification used AI for gap analysis and VAT lookup. The planning prompt asked about “a payment arriving exactly at expiry” and “a refund retried after a lost response”. Those prompts led to the strict clock boundary and owned refund replay cases in V6 and V9. The final submission should add the engineer's actual verification results. |

The example email selector trusts whoever enters a known sample address. A production service would derive ownership from an authenticated identity. Real payment/refund requests need provider idempotency keys, verified and deduplicated callbacks, and reconciliation of unknown outcomes. A provider call cannot share a MongoDB commit. Use durable operation IDs, reconcile late results against the deadline and reverse late authorizations before capture where the provider supports it. For real email, use provider-supported idempotency, retain provider message IDs for reconciliation, enforce bounded retry caps with a dead-letter queue and alerting for permanent bounces, and evolve from MongoDB outbox polling to a dedicated message broker or delayed queue (e.g., SQS, RabbitMQ or BullMQ) under higher workloads. The one-receipt guarantee can be demonstrated end to end in the local mailbox (`/mailbox` and `GET /api/mailbox`).

The Phase 1 deliverables define behavior, persistence, interfaces and verification. Application code, task generation, real integrations and deployment belong to later work.
