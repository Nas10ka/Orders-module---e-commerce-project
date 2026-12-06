# Local startup and acceptance guide

This is the run guide for the planned implementation. The Phase 1 checkout contains design documents. The Compose services, npm commands and tests below are the interface the implementation must supply. [Requirement-to-scenario map](plan.md#validation-traceability) · [HTTP contract](contracts/openapi.yaml)

## Start the local app

Use Docker with Compose v2. The optional HTTP walkthrough uses a POSIX shell, `curl` with `--json` support, `jq` and `uuidgen`. The containers provide Node.js 24, npm, MongoDB and the test browser. Run from the repository root.

```sh
docker compose build
docker compose up -d mongo
docker compose run --rm init
docker compose up -d --wait api worker web
```

The init job waits for MongoDB, initializes `rs0` with member `mongo:27017` on first boot, waits for a writable primary, creates indexes, then seeds missing records. Re-running it preserves orders, stock, counters and pending receipts. The API and worker use `MONGODB_URI=mongodb://mongo:27017/orders?replicaSet=rs0`. Only the API and web ports need publishing on loopback. The web app proxies browser requests under `/api` to NestJS.

Open the web app at `http://localhost:5173`. The HTTP walkthrough uses `http://localhost:3000/api`. Worker setting `MAILBOX_MODE` accepts `deliver` (default) or `paused`. Compose reads the variable when creating the worker. A named database volume survives service restarts and `docker compose down`.

## Sample data

The fictional records below let reviewers run the journey without registration. Automated cases use their own seeded databases and can change edge-case records there.

| Sample email | Delivery / currency | Starting completed / abandoned | Assigned codes |
| --- | --- | --- | --- |
| `alex@example.test` | GB / GBP | 4 / 2 | FURN10 (10% furniture), ALL10 (10% any category), FREE100 (100% any), OLD10 (expired), ALEX5 (5% electronics) |
| `bea@example.test` | IE / GBP | 0 / 0 | Own active FURN10 |
| `cara@example.test` | IE / EUR | 0 / 0 | Own active FURN10 |
| `empty@example.test` | GB / GBP | 0 / 0 | No coupons or orders |

| Product ID | Category | GBP / EUR minor-unit price | Initial available units | Backorders |
| --- | --- | --- | ---: | --- |
| `chair` | furniture | 1999 / 1999 | 30 | No |
| `radio` | electronics | 1000 / 1000 | 20 | No |
| `lamp` | electronics | 1000 / 1000 | 1 | No |
| `shelf` | furniture | 1200 / 1200 | 1 | Yes |
| `token` | uncategorised | 5 / 5 | 20 | No |
| `gbp-only` | uncategorised | 350 / missing | 2 | No |

## Walk one order through the API

Review two chairs and one radio. The sample owner supplied in the header must also own every subsequent action.

```sh
api=http://localhost:3000/api
customer=alex@example.test
basket='{"items":[{"productId":"chair","quantity":2},{"productId":"radio","quantity":1}],"couponCode":"FURN10"}'
review=$(curl -fsS -H "X-Customer-Email: $customer" --json "$basket" "$api/order-reviews")
printf '%s\n' "$review" | jq '.checkout | {subtotalMinor,discountMinor,vatMinor,totalMinor}'
```

Expect 4998, 400, 920 and 5518 respectively. After checking the review, confirm the same basket. Keep the request body and key if the response is interrupted.

```sh
token=$(printf '%s' "$review" | jq -er '.reviewToken')
placement=$(jq -cn --argjson basket "$basket" --arg token "$token" '$basket + {reviewToken:$token}')
create_key=$(uuidgen)
order=$(curl -fsS -H "X-Customer-Email: $customer" -H "Idempotency-Key: $create_key" --json "$placement" "$api/orders")
ref=$(printf '%s' "$order" | jq -er '.reference')
printf '%s\n' "$order" | jq '{reference,createdAt,expiresAt}'
```

The two timestamps differ by exactly ten minutes. Pause email delivery, then pay before that deadline. The charge and detail must show GBP 5518 paid while delivery remains paused.

```sh
MAILBOX_MODE=paused docker compose up -d --no-deps --force-recreate --wait worker
pay_key=$(uuidgen)
curl -fsS -H "X-Customer-Email: $customer" -H "Idempotency-Key: $pay_key" --json '{"simulate":"success"}' "$api/orders/$ref/payments" | jq .
curl -fsS -H "X-Customer-Email: $customer" "$api/orders/$ref" | jq '{orderStatus,paymentStatus,payment}'
docker compose exec -T -e ORDER_REF="$ref" mongo mongosh --quiet orders --eval 'db.mailbox.countDocuments({_id:process.env.ORDER_REF})'
```

Expect zero mailbox entries. Restart the API and worker, then resume delivery. Inspect the mailbox until the receipt appears, allowing up to 60 seconds after recovery. The saved item quantities, discount, VAT, currency and total must match the paid order.

```sh
docker compose restart api worker
MAILBOX_MODE=deliver docker compose up -d --no-deps --force-recreate --wait worker
curl -fsS -H "X-Customer-Email: $customer" "$api/mailbox" | jq '.receipts'
docker compose exec -T -e ORDER_REF="$ref" mongo mongosh --quiet orders --eval 'db.mailbox.find({_id:process.env.ORDER_REF}).toArray()'
```

You can also inspect confirmation delivery status directly on `Order detail` (`/orders/:reference`) and view delivered emails in the `Simulated mailbox` view (`/mailbox`).

Discard the first refund response to simulate a lost reply. Retry with the original key. The returned refund must refer to the original charge and amount. History shows this order as refunded.

```sh
refund_key=$(uuidgen)
refund_url="$api/orders/$ref/refunds"
curl -fsS -o /dev/null -H "X-Customer-Email: $customer" -H "Idempotency-Key: $refund_key" --json '{"simulate":"success"}' "$refund_url"
curl -fsS -H "X-Customer-Email: $customer" -H "Idempotency-Key: $refund_key" --json '{"simulate":"success"}' "$refund_url" | jq '{id,paymentId,amountMinor,currency}'
curl -fsS -H "X-Customer-Email: $customer" "$api/orders" | jq '.orders'
```

## Run the planned suites

```sh
docker compose run --rm checks npm run test:unit
docker compose run --rm checks npm run test:integration
docker compose run --rm checks npm run test:e2e
```

The checks container uses the locked dependencies and a matching Playwright Chromium build. Integration and browser suites start isolated API/worker contexts against a fresh test database on the same replica set. The harness controls application time and worker interruptions directly. No clock-changing or failure-injection route is exposed in the customer API.

### V1. Catalogue and customer

Browse before selecting an email. Check product name, description, category, availability, backorder permission and prices. Select ` ALEX@EXAMPLE.TEST ` and verify the GB/GBP profile. Submit empty, malformed and unknown emails, an empty basket, unknown product IDs, and zero, negative or fractional quantities. For an IE/EUR customer (`cara@example.test`), `gbp-only` is hidden in the catalogue UI while direct API review/placement returns `422 PRICE_UNAVAILABLE`. Use test-only profiles with an unsupported country and currency. Verify correction messages, retained basket, and zero orders or stock changes for each invalid request.

### V2. Worked prices and rounding

Review, create and pay each basket. Compare the review to the immutable detail reached from history, the history row's total/currency, and the mailbox receipt. Use two chairs and one radio with the customer's own FURN10. Furniture subtotal is 3998 minor units, rounded discount 400 and taxable amount 3598. Electronics subtotal and taxable amount are both 1000.

| Customer | Furniture VAT | Electronics VAT | Subtotal | Discount | VAT | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Alex, GB/GBP at 20% | £7.20 | £2.00 | £49.98 | £4.00 | £9.20 | £55.18 |
| Bea, IE/GBP at 23% | £8.28 | £2.30 | £49.98 | £4.00 | £10.58 | £56.56 |
| Cara, IE/EUR at 23% | €8.28 | €2.30 | €49.98 | €4.00 | €10.58 | €56.56 |

With ALL10, one £0.05 token yields £0.01 discount, £0.04 net, £0.01 VAT and £0.05 total. Enter two separate rows of one token each. Expect one line of quantity two, £0.10 subtotal, £0.01 discount, £0.02 VAT and £0.11 total. These distinguish half-up rounding and aggregation before rounding.

### V3. Coupon eligibility and reuse

Try OLD10, an unknown code, Bea using Alex's ALEX5, a furniture code on electronics only, and a payload with two coupons. Correct or remove the code before placement. FURN10 skips electronics and uncategorised lines in a mixed basket. ALL10 also discounts uncategorised products. FREE100 gives a zero total. Repeat FURN10 on a new eligible order after each previous state (unpaid, confirmed, expired and refunded). Expect the same eligible discount every time. Expire the coupon in a test fixture between review and placement. The attempted creation must fail atomically.

### V4. Competing reservations

Have Alex and Bea review the last lamp before either places an order. Submit both placements concurrently with distinct keys and connections. Expect one creation and one `409 INSUFFICIENT_STOCK`, one held unit, zero available units and no losing order. Include a chair on the losing request in a controlled run and check that its stock is untouched by the losing transaction.

In one run, expire the winner and replay expiry. Exactly one lamp returns and the loser can place a newly reviewed order. In a fresh run, pay and fully refund the winner. Available lamps stay at zero. For a shelf order of three, show one reserved and two backordered. Unpaid expiry restores exactly one. A wholly backordered line restores zero.

### V5. Reviewed and saved orders

Change a listed price, discount percentage or the shelf's available allocation between review and creation. Expect `409 REVIEW_CHANGED` with a new valid breakdown and no order. Display the revision and require an explicit confirmation before creating it. If the item has become unsellable, show the affected line for correction. Reject attempts to submit a client price or total.

Lose a successful create response and send the identical key and body again after stock changes. Expect HTTP 200 with the same 8-digit numeric reference (`/^\d{8}$/`), creation time and deadline, one order and one reservation. Repeat with two simultaneous submissions of the same key. Changing input under that committed key yields `409 IDEMPOTENCY_MISMATCH`. After creation, change customer delivery/currency, catalogue fields and coupon data in the isolated database. Payment, history, detail, receipt and refund must use the original snapshot.

### V6. Payments and deadlines

Decline at minute nine. Verify the last attempt, unpaid status, original hold and deadline, and absence of a charge or confirmation. Retry before expiry with a new success key. Expect one charge, one completion and one pending or delivered confirmation. Replay the decline key and then the success key. Each returns its recorded result. Also submit simultaneous successes under different keys before expiry. Only one can charge the order. Pay a FREE100 order through the same simulator at 0.00.

Use independent orders created at 12:00:00.000 UTC. Set the locked payment decision time to 12:09:59.999, 12:10:00.000 and 12:10:00.001. Only the first succeeds. Race payment with expiry at equality and force one transaction retry across the boundary. Check the persisted winner, released or consumed units, attempts, counters and confirmation count. A payment committed before expiry still replays successfully after expiry.

### V7. Browser closed and restart

Create an unpaid order, close all browsers and send no customer requests. Observe the database directly. Within five seconds of the original deadline the worker must persist expired status, release only held units and increment the abandoned count. Reopen history and verify the expired row and unavailable payment action.

Repeat with a restart inside the payment window, then with the worker stopped until after the deadline. The first retains its original deadline. The second reconciles within five seconds of service recovery. While the worker is stopped, use a different overdue order to verify that late payment rejects immediately. Run two workers on the same overdue order. Starting Alex at 4 completed / 2 abandoned, one payment and one expiry produce 5 / 3. Retry payment and expiry, restart, and refund the paid order. Counts stay 5 / 3.

### V8. Delivery outage and restart

Pause the mailbox adapter before paying. Confirm the API returns success while delivery remains paused, the obligation is durable, `OrderDetail.confirmation` reports `pending` with `lastError`, and both MongoDB and `GET /api/mailbox` contain zero receipts for that order. Restart the API and worker with the database volume intact. Resume delivery and measure wall time from recovery. Within 60 seconds expect `OrderDetail.confirmation` to report `delivered` and one receipt visible in MongoDB, `GET /api/mailbox`, and `/mailbox` addressed to the saved email, with the original charge ID, quantities, discount, VAT, currency and total, while other customers see zero leaked receipts.

Separately terminate a worker after claiming but before writing, then after the mailbox upsert but before acknowledgement. Start a second worker and allow the ten-second lease to expire. Verify one mailbox document, one delivered job and one charge in each run. Replay a stale acknowledgement to confirm it cannot overwrite the new claim. Also refund before delivery resumes. The receipt still describes the original paid purchase.

### V9. Full refunds and lost responses

In a fresh fixture, Alex buys two chairs and the last lamp with FURN10 for £55.18. Reject refunds for unpaid or expired orders and bodies supplying any amount, including a partial amount. Simulate a refund failure. Detail still shows paid status and the original charge. Retry using a fresh success key, discard its reply, and submit the same key/body again. Check the identical refund ID, original payment ID and GBP 5518. Race two new keys in a separate run. Expect a single successful refund across all keys, both statuses refunded, the original successful charge preserved, zero available lamps and no counter change.

### V10. Scoped history and actions

Seed orders in multiple states for Alex and Bea. Switch between emails and verify isolated newest-first lists, including the reference tie-break for equal timestamps. Check date, reference, total, currency and both statuses. Each detail shows the saved items, amounts and only eligible actions. As Bea, send detail, payment and refund requests for Alex's reference, including replay of Alex's keys. Compare each response to the same action on an absent reference. Expect the same 404 body and no side effects. Check `empty@example.test` sees empty history and a route back to the catalogue.

### V11. Phone and desktop checkout

Run the full Playwright journey at literal 360 px and 1280 px CSS viewport widths with fresh fixtures. At each width select Alex, browse, edit quantities, correct an invalid coupon, review, place, decline, retry, find the order in history and request a full refund. Verify that non-backorderable items disable `Increase` at their stock cap (and disable all quantity controls when `inStock` is zero) while backorderable items remain selectable, and verify `Order detail` confirmation status plus `/mailbox` isolation. Select controls by their visible names. Assert that content fits the viewport on every screen, including error, mailbox and refunded states (`document.documentElement.scrollWidth <= window.innerWidth`). Check that the £4.00 discount, VAT rate and £9.20 tax, £55.18 paid and £55.18 refunded are legible and labelled without assistance.
