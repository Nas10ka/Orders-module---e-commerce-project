# Orders data model

MongoDB is the system of record. Store dates as UTC BSON dates at millisecond precision and expose ISO 8601 UTC timestamps. Store quantities, minor-unit amounts and counters as nonnegative integers. The API accepts and emits integers within JavaScript's safe range. Calculate intermediate products with exact integer arithmetic and reject an unrepresentable result before any write. [HTTP representation](contracts/openapi.yaml)

## Existing customers and products

| Collection | Source fields and mapping | Rules |
| --- | --- | --- |
| `customers` | Map assessment `id` to string `_id`. Preserve `name`, `email`, `deliveryCountry`, `orderCurrency`, `completedOrdersCount`, `abandonedOrdersCount` and embedded `discountCoupons[]`. Add unique `emailKey` (trim and lowercase) and an internal write revision. | Resolve one existing customer by email. Use GB/IE and GBP/EUR independently. Start counts from the source. All order reads, replays and actions bind to this customer's stable ID. |
| Embedded coupon | `code`, `expired` boolean, numeric `discountPercentage`, `category` equal to furniture, electronics or null. Preserve the exact decimal percentage on import, for example using BSON Decimal128. | Look up one code within its owner. Match the stored code after trimming input. An active coupon must match at least one line. Null category matches all lines, including uncategorised products. An eligible order never consumes a coupon. |
| `products` | Map string `id` to `_id`. Preserve `name`, `shortDescription`, nullable `category`, `inStock`, `allowSellingWhenOutOfStock`, `priceList.gbpMinor?`, `priceList.eurMinor?`. Add an internal write revision. | `inStock` counts available units. A missing currency price blocks that line. A listed zero price is valid. Prices exclude VAT. Stock never falls below zero. |

Bootstrap the replica set, create collections and indexes, then import existing records if supplied. The assessment currently provides structures and no records. Seed the documented fictional IDs with insert-only upserts. Re-running setup preserves live stock, customer counts, orders and pending work. [Assessment §§6.1–6.2](../../Full-Stack%20Engineering%20Assessment.pdf) · [Fixtures](quickstart.md#sample-data)

## Orders, financial attempts and delivery

| Collection | Fields and relationships |
| --- | --- |
| `orders` | String `_id` is the stable 8-digit numeric public reference (`10000000`–`99999999`, randomly allocated with collision check inside the creation transaction). `customerId` links the owner. `creationKey`, `requestDigest`, `createdAt`, `expiresAt`, immutable `checkout`, mutable `orderStatus`, `revision`, optional `expiredAt`, `lastPaymentAttemptId`, `paymentId`, `lastRefundAttemptId`, `refundId`. One order per successful placement. |
| Embedded `checkout` | `customer` contains the original email, delivery country and currency. `coupon` contains the applied code, exact percentage and category, or null. `vatRatePercent`, `lines[]`, `subtotalMinor`, `discountMinor`, `vatMinor` and `totalMinor` are immutable. Percentages in coupon responses use decimal strings to retain precision. |
| Embedded line | `productId`, `name`, `shortDescription`, nullable `category`, `quantity`, `reservedQuantity`, `backorderedQuantity`, `unitPriceMinor`, `subtotalMinor`, `discountMinor`, `vatMinor`, `totalMinor`. One line per product. The recorded reservation is the quantity allocated at creation. Order status determines whether it is still held. |
| `attempts` | Unique string `_id`, `orderReference`, `kind` (payment or refund), `key`, `requestDigest`, `outcome`, `amountMinor`, `currency`, `recordedAt`. Payments succeed or decline. Refunds succeed or fail and carry a `paymentId` pointing to the original successful charge. Each attempt is immutable. A declined/failed amount describes the attempted amount. Only success moves simulated money. |
| `confirmations` | One outbox document per successful payment. `_id = orderReference`, immutable `payload`, `state` (pending, leased, delivered), `attemptCount`, `nextAttemptAt`, optional `leaseToken`, `leaseUntil`, `deliveredAt`, `lastError`. Payload holds order reference, recipient, payment ID, paid time and the original checkout breakdown. Read-only projection on `GET /api/orders/{reference}` maps `pending`/`leased` to public `pending` and `delivered` to `delivered`. |
| `mailbox` | One visible receipt per order. `_id = orderReference`, immutable `recipient`, `paymentId`, `paidAt`, `checkout`, `deliveredAt`. Copy from the confirmation payload. A refund, later profile change or catalogue change cannot rewrite a receipt. Exposed read-only via `GET /api/mailbox` by scoping `mailbox._id` to orders owned by `customerId`, sorted by `deliveredAt DESC, _id DESC`, with derived subject `Order confirmation <orderReference>`. |

### Indexes

| Collection | Index and purpose |
| --- | --- |
| Customers and products | Default unique `_id` on both and unique `customers.emailKey` for deterministic customer selection. |
| Orders | Unique `(customerId, creationKey)` for lost creation responses. `(customerId, createdAt DESC, _id DESC)` supports stable newest-first history. `(orderStatus, expiresAt)` is an ordinary index for overdue unpaid orders. |
| Attempts | Unique `(orderReference, kind, key)` identifies one command. Unique `(orderReference, kind)` filtered to `outcome = succeeded` enforces one successful charge and one successful refund across all keys. |
| Confirmations and mailbox | Their default unique `_id` protects both the obligation and the visible receipt. `(state, nextAttemptAt)` and `(state, leaseUntil)` support due and abandoned claims. |

## Review and pricing

1. Resolve the customer, validate supported country/currency, and aggregate duplicate product IDs before pricing or stock checks. Require a nonempty basket of positive whole quantities. Process product IDs in a stable order. Select the customer's listed currency price.
2. For quantity `q`, let `reservedQuantity = min(q, inStock)` and `backorderedQuantity = q - reservedQuantity`. A positive shortfall requires permission to sell out of stock. Review computes these quantities without writing inventory.
3. For each line, `subtotalMinor = q × unitPriceMinor`. For a matching coupon with percentage `p`, round `subtotalMinor × p / 100` half up to get `discountMinor`. Use zero on other lines. Store percentages from 0 to 100 inclusive as exact decimals. Represent a fractional percent as an integer ratio for the calculation.
4. Let `net = subtotalMinor - discountMinor`. Round `net × vatRatePercent / 100` half up to get `vatMinor`. A line total is `net + vatMinor`. For a nonnegative exact ratio `n/d`, half up is integer division of `(2n + d)` by `2d`. Sum the rounded line amounts for each order total.
5. Hash a versioned, consistently ordered representation of the owner, normalized basket/coupon and full review-visible snapshot, including reserved and backordered quantities. Return it as `reviewToken`. Creation recomputes the review under the transaction. A different valid result returns a fresh review for confirmation. A line that can no longer be sold returns a field/product error. Both outcomes leave the basket available to edit.

## Lifecycle and transaction boundaries

| Persisted order status | Public payment status | Meaning of recorded units | Financial actions |
| --- | --- | --- | --- |
| `awaiting_payment` | `unpaid` | Held until the deadline, including after a decline | Pay or retry before expiry |
| `confirmed` | `paid` | Consumed at the accepted payment | Full refund |
| `expired` | `expired` | Released by the winning expiry transition | None |
| `refunded` | `refunded` | Remain consumed | None |

Derive the public payment status from the lifecycle. Preserve the successful charge as a historical record after refund. A read that finds an overdue, still-unprocessed order presents it as expired with no actions. Backend reconciliation persists expiry and its stock/counter effects even without a read.

Use short primary transactions with snapshot reads and majority write concern. Pass the same session to every operation and perform the writes sequentially. On a transient conflict, retry the entire decision against current records. On an unknown commit outcome, retry the commit and resolve the original owned key/result. An unresolved transport result is retryable with that same key. Never run network calls inside a transaction callback.

| Command | Guard and reads | Writes in the same commit |
| --- | --- | --- |
| Create | Resolve the owner, then look up `(customerId, creationKey)` before revalidating stock or coupon. For a new key, obtain a modifying revision update on the customer (including coupons) and each product in sorted ID order. This also locks a fully backordered line with zero held units. Use current locked values to validate the review token. | Allocate a collision-checked random 8-digit numeric reference (`10000000`–`99999999`), decrement `inStock` by each line's held amount, then insert the order and creation identity. Set `createdAt` from the app clock at placement and `expiresAt = createdAt + 600,000 ms`. All provisional revisions and stock writes roll back on failure. |
| Pay or decline | Find the order by owner and reference. Resolve an existing attempt key first. Lock the order with a real revision increment, recheck the key and lifecycle, then read the application clock. Require awaiting payment and `now < expiresAt` on the winning attempt. | Decline inserts a declined attempt and sets its last-attempt pointer. Success inserts the charge from the saved total/currency, sets last attempt and successful payment pointers, marks the order confirmed, increments the completed count once and inserts the pending confirmation. Changing status consumes the hold. Stock was already deducted at placement. |
| Expire | An indexed scan selects awaiting orders with `expiresAt <= now`. Under an order write lock recheck state and time. A late pay can invoke this same transition. | Move to expired, record `expiredAt`, restore each line's `reservedQuantity` to its product in stable order and increment the owner's abandoned count once. Keep order and attempt history. A late payment returns its rejection after the expiry commit so that release and counts persist. |
| Full refund | Resolve owner and original attempt key before terminal-state handling. Lock and recheck the order. A new attempt requires confirmed state and the successful payment. Take its full amount and currency from the charge. | Insert a linked refund attempt and set the last-refund pointer. On success set the successful refund pointer and transition to refunded. A failed simulator result leaves the order confirmed and permits a new attempt. Stock, coupons, counters and the original charge keep their values. |

A replay with the same owner, operation, key and canonical input returns the originally committed result. Bind the creation digest to the normalized items, coupon and accepted review token. Bind a financial attempt to its kind, order and requested simulation outcome. A key reused for different input returns `IDEMPOTENCY_MISMATCH`. If a unique insert loses a race, discard the failed transaction, load the winning owned record, then apply the same rules. A distinct key issued after a successful operation cannot create a second financial success.

The decisive payment time is the clock sample after acquiring the order write lock, immediately before the state decision. Re-read it on every full transaction retry. A successful pre-deadline decision may return to the browser after the deadline. At equality only expiry is eligible. Both processes use the same local system clock. Integration tests can replace it with a controlled UTC clock.

## Confirmation delivery

1. Start the Nest worker as its own process. On database readiness, immediately scan overdue orders and due confirmation jobs. Repeat at one-second intervals. Drain indexed results in bounded batches with another pass while work remains. Run expiry and delivery independently so a slow mailbox cannot hold up expiry.
2. Claim one pending job with `nextAttemptAt <= now` or a leased job with `leaseUntil <= now`. Use a single modifying `findOneAndUpdate`. Set state to leased, assign a fresh unique token, set a 10-second lease, and increment the attempt count. A second worker can claim abandoned work after that lease.
3. Deliver the immutable payload by upserting `mailbox._id = orderReference` with insert-only fields and majority acknowledgement. A duplicate-key race reads the existing receipt and verifies the order/payment identity. This operation can run repeatedly and yields one visible receipt.
4. Acknowledge delivery by matching the order reference, leased state and token. Mark delivered, record the time and clear the lease. A stale token cannot change a newer claim. On a temporary failure, conditionally return the matching job to pending with a 1, 2, 4, then 8-second capped delay. Continue retrying while the local mailbox is unavailable; in production, enforce a bounded retry limit and route permanent delivery failures (such as hard bounces) to a dead-letter queue with operator alerting.
5. If the worker stops before the mailbox write, the next claimant writes the receipt. If it stops after the mailbox write, the next claimant finds the receipt and acknowledges it. A restart after payment but before the first claim finds the pending job immediately. Even a refund before delivery leaves the original paid receipt due.

The payment HTTP response waits for its MongoDB commit. Its response path performs no mailbox work. The five-second expiry and 60-second recovered-delivery measurements use the local sample workload. [Recovery scenarios](quickstart.md#v7-browser-closed-and-restart)
