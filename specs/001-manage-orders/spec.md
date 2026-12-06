# Feature Specification: Orders Module

**Feature Branch** `master` (current checkout)  
**Created** 2026-12-05  
**Status** Implemented  
**Input** Fena’s assessment, §§6–7, defines the existing catalogue and the customer’s order journey. The requested stack and the assessment submission requirements are recorded in the [planning inputs](planning-inputs.md). [Source assessment](../../Full-Stack%20Engineering%20Assessment.pdf)

An existing customer can review an order’s price, reserve available stock, pay within ten minutes, find their order again, and request a full refund. [Approved decisions](#approved-decisions)

## User Scenarios & Testing

### User Story 1 - Review the price and create an order (Priority: P1)

A customer browses the catalogue, enters their existing email, chooses quantities, and reviews the amount payable before placing the order.

**Why this priority** The customer needs to know whether they can buy the goods and what they will pay.  
**Independent test** Use two products and a known email. Compare the review and saved order with the worked example below.

1. **Given** a UK customer paying in GBP, **when** they order two furniture items at £19.99 each and one electronics item at £10.00 with a 10% furniture coupon, **then** the review shows £49.98 before discount and VAT, £4.00 discount, £9.20 VAT, and £55.18 payable. Placing the order preserves that breakdown.
2. **Given** an Irish customer paying in GBP, **when** they place the same order at the same GBP prices, **then** VAT is £10.58 and the total is £56.56. An Irish customer with those same numeric prices in EUR sees €10.58 and €56.56.
3. **Given** an unknown email, an empty basket, invalid quantity, unavailable item, or missing price in the customer’s currency, **when** the customer submits, **then** the app identifies the problem, preserves the basket for correction, and creates no order.
4. **Given** a coupon that is expired, belongs to another customer, or matches no line, **when** the customer applies it, **then** they can remove or replace it before submitting. A valid coupon without a category discounts every line, including uncategorised goods.
5. **Given** one remaining unit of a product that disallows backorders, **when** two customers submit orders before either pays, **then** exactly one order reserves the unit. If that order expires unpaid, the other customer can reserve the released unit.
6. **Given** a customer has used a coupon, **when** they use the same active code on another eligible order, **then** the new order receives the discount even if the previous order is still unpaid, paid, expired, or refunded.

### User Story 2 - Pay before the deadline and receive confirmation (Priority: P1)

A customer can try a simulated payment, recover from a decline, and receive a receipt even when email delivery is interrupted.

**Why this priority** Payment determines whether the order completes and whether the customer should receive confirmation.  
**Independent test** Start with two unpaid orders. Decline and retry one before its deadline. Close the browser on the other and let it expire.

1. **Given** a declined attempt at minute nine, **when** the customer retries successfully before the original deadline, **then** they see a confirmed order and paid amount immediately. The decline preserves the stock reservation until that deadline. Payment consumes the reservation once.
2. **Given** an order created at 12:00:00, **when** payment is accepted at 12:09:59, **then** it can succeed. At or after 12:10:00 an unpaid order is expired and rejects payment, even if the browser was closed or background processing was interrupted.
3. **Given** a successful payment while email delivery is unavailable, **when** the customer views the result, **then** the order is already confirmed. After delivery recovers, the local mailbox receives one confirmation with the original items, quantities, discount, VAT, currency, and total.
4. **Given** the same payment is submitted twice or expiry runs concurrently, **when** the actions finish, **then** there is one final payment outcome. Only a successful payment produces a confirmation.
5. **Given** a customer starts with four completed and two abandoned orders, **when** one new order is paid and another expires unpaid, **then** the counts become five and three. Refunding the paid order or replaying expiry leaves those counts intact.

### User Story 3 - Find an order and request a full refund (Priority: P2)

A customer returns to order history, checks the order and payment statuses, and requests the full amount previously paid.

**Why this priority** A customer needs a reliable record and a way to recover their payment.  
**Independent test** Start with paid, expired, and refunded orders for two sample customers. Inspect history, open a paid order, and request its refund twice.

1. **Given** orders for two sample customers, **when** one customer’s email is selected, **then** only that customer’s orders appear, newest first. Their details show original amounts, statuses, and available actions. Using the other customer’s order reference reveals no details. Attempts to pay or refund that order are rejected.
2. **Given** a customer paid £55.18 for an order that included the last unit of a stocked item, **when** they request a full refund, **then** the local simulation records one £55.18 refund, preserves the original payment, and shows both statuses as refunded. The item still has zero units available. A repeat request cannot refund again.
3. **Given** an unpaid or expired order, **when** its details are opened, **then** refund is unavailable. A partial refund request is rejected. Changes to catalogue prices or customer details never reprice a historical order.

### Edge Cases

- Combine repeated entries for a product before checking stock and rounding money. If any line fails, the whole creation fails. Retrying the same submission after a lost response must return the original order.
- If a price, discount, or available quantity changes the customer’s reviewed order, show the revised breakdown before they confirm creation.
- If a customer orders three units of a product that allows backorders and one unit is available, reserve one and show two as backordered. Unpaid expiry returns exactly one unit to available stock.
- A restricted coupon skips nonmatching and uncategorised products. A 100% discount can produce a zero total, which follows the same local payment flow at 0.00.
- A restart during the payment window preserves the original deadline. After a longer outage, overdue unpaid orders expire and pending confirmations resume without a customer visit.
- A customer with no orders sees an empty history and can return to the catalogue.

## Requirements

### Functional Requirements

| ID | Required behaviour |
| --- | --- |
| FR-001 | Show product name, description, category, and availability. Require an existing customer’s email to create an order. A missing, invalid, or unknown address prevents creation. Use the delivery country and order currency from that customer’s record. |
| FR-002 | Accept one or more known products with positive whole quantities. Use each product’s listed price in GBP or EUR, in pence or cents, excluding VAT. Hide products missing a price in the selected customer’s currency in the catalogue UI (showing all products while browsing anonymously), block checkout submission if a basket retains an unpriced item until removed, and reject missing prices on the API. Reject unsupported delivery countries or currencies. |
| FR-003 | At order creation, reserve available units for the ten-minute payment window. Two orders cannot reserve the same unit. If a line exceeds availability and its product disallows backorders, reject the whole order and release any units held for it. In the UI, prevent increasing or adding units beyond available stock (and disable quantity controls when zero units remain) for products that disallow backorders, while keeping decrease enabled for items already in the basket and keeping backorderable products selectable. For products that permit backorders, record only the shortfall as backordered. Successful payment consumes the reservation once. |
| FR-004 | Accept at most one unexpired coupon assigned to the customer. Check eligibility at creation for each order. Apply the percentage to matching lines, or to all lines for a coupon without a category. The customer can reuse the code on every eligible order while it is active. |
| FR-005 | For each line, multiply the unit price by quantity, round the eligible discount, then calculate VAT on the discounted amount. Round each discount and VAT amount to the nearest penny or cent, with halves rounded up. Sum the rounded lines. Show items, quantities, unit prices, subtotal, discount, VAT rate and amount, currency, and total before placement. |
| FR-006 | On creation, assign a stable, unique 8-digit numeric order reference (`10000000`–`99999999`) and record the customer email, country, currency, item descriptions and prices, coupon, tax rate, amounts, creation time, and payment deadline. The saved breakdown governs payment, confirmation, history, and refund. |
| FR-007 | Offer simulated success and decline for unpaid orders before the deadline. Preserve the last attempt outcome. Allow retry after a decline until the original deadline. Accept at most one successful payment per order, strictly before the deadline. |
| FR-008 | Expire every still-unpaid order ten minutes after creation, independently of browsers and customer requests. Release only its reserved units, exactly once. Use the application’s time. Reject late payment even during recovery, reconcile overdue orders automatically, and retain expired orders in history. |
| FR-009 | Successful payment must create a durable obligation to send the customer an order confirmation. Complete payment independently of email delivery. Retry temporary failures and expose read-only confirmation delivery progress on order detail plus one visible confirmation per paid order in a customer-scoped local mailbox view and API. |
| FR-010 | Allow one simulated full refund of the original paid total in the original currency. Record the refund alongside the payment. A refund returns money only and never restocks goods. If the refund fails, the order remains paid. Retrying after an interrupted response must never issue a second refund. |
| FR-011 | Limit the order list, detail lookup by reference, simulated mailbox receipts, and payment and refund actions to orders belonging to the selected sample customer email. List orders newest first with reference, date, total, currency, and both statuses. Show the saved breakdown, confirmation status, and available actions on the detail view. |
| FR-012 | Update the existing customer’s completed count once on successful payment and abandoned count once on unpaid expiry. Keep historical completions after refund. Repeats, declines, and restarts cannot double-count an order. |
| FR-013 | Support browsing, checkout, payment, history, simulated mailbox inspection, and refund on phone and desktop. Keep totals, errors, and actions readable and usable at both sizes. |

Only GB and IE deliveries qualify. For this assessment, all products use the standard VAT rate of the delivery country at order creation. The rates checked on 2026-12-05 were **20% for GB** and **23% for IE**. [GOV.UK VAT rates](https://www.gov.uk/vat-rates) · [Irish Revenue VAT rates](https://www.revenue.ie/en/vat/vat-rates/search-vat-rates/current-vat-rates.aspx)

| Event | Order status | Payment status | Available customer actions |
| --- | --- | --- | --- |
| Order created, or payment declined before deadline | Awaiting payment | `unpaid` | View, simulate payment or retry |
| Payment succeeds before deadline | Confirmed | `paid` | View, request full refund |
| Deadline reached while unpaid | Expired | `expired` | View |
| Full refund succeeds | Refunded | `refunded` | View original payment and refund |

### Key Entities

- **Customer** owns orders and coupons. Their existing profile supplies their email, delivery country, currency, and starting order counts.
- **Product** supplies its description, category, stock, permission to backorder, and optional prices for each currency.
- **Discount coupon** belongs to one customer and carries a code, expiry flag, percentage, and optional category of furniture or electronics.
- **Order and order lines** preserve the customer’s purchase and its pricing at creation. Each line records the requested quantity and any backordered quantity.
- **Payment attempt and refund** record outcomes and amounts against an order. The refund refers to the successful payment.
- **Confirmation** records the recipient, purchased items, original amounts, and delivery progress so a temporary failure can be retried.

## Success Criteria

### Measurable Outcomes

| ID | Acceptance measure |
| --- | --- |
| SC-001 | All three price examples in Story 1 match to the penny or cent in review, order history, and confirmation. A 10% coupon on one £0.05 item gives a £0.01 discount under the specified rounding rule. |
| SC-002 | In the before, exactly-at, and after-deadline cases, zero late payments succeed. With every browser closed, unpaid expiries appear in history within five seconds of the deadline or within five seconds of local service recovery. |
| SC-003 | In a local test with delivery paused, payment completes while delivery is still paused. Following a restart and delivery recovery, one confirmation appears within 60 seconds and the recorded payment still agrees with the order. |
| SC-004 | When two customers submit valid orders for the last restricted unit before either pays, exactly one order reserves it. Unpaid expiry restores one unit. Successful payment followed by a refund restores zero. Repeating creation, payment, expiry, or refund produces zero duplicate orders, charges, stock allocations, count increments, or refunds. |
| SC-005 | At 360 px and 1280 px viewport widths, a reviewer can create, pay, find, and fully refund a sample order without horizontal scrolling or help. They can identify the discount, VAT, total paid, and refund amount from its details. |

## Assumptions

### Approved decisions

The project owner approved these policies on 2026-12-05.

| Gap in the assessment | Approved policy | Requirements |
| --- | --- | --- |
| When does an order tie up stock, and what releases it? | Reserve on creation for the ten-minute payment window. Payment consumes the hold. Unpaid expiry releases it. A refund returns money only. | FR-003, FR-008, FR-010 |
| How often may a customer use their coupon? | The customer may reuse an active coupon on every eligible order. | FR-004 |
| Whose orders can someone view or act on in the demo? | Only orders belonging to the entered sample customer email can be listed, opened, paid, or refunded. | FR-011 |

### Other gaps and working assumptions

| Gap in the assessment | Working assumption |
| --- | --- |
| Customer and product records | The assessment describes the fields. The workspace contains no seed records, and the PDF has no attachments. Use repeatable fictional fixtures covering both countries, both currencies, restricted stock, backorders, and coupon eligibility unless original records are supplied. |
| Email matching and identity | Trim surrounding whitespace and match sample emails case-insensitively. The email selects a demo customer. Anyone who knows a sample address can select it. Use fictional customer data locally. |
| Currency and charges | The profile determines currency independently of country. Products without a listed price in the selected customer’s currency are hidden in the catalogue UI and rejected by the API (`PRICE_UNAVAILABLE`). No currency conversion, shipping charge, or additional fee enters the total. |
| Monetary precision and eligibility | Use the line-rounding rule in FR-005 and the coupon’s eligibility at order creation. Totals remain fixed through the payment window. Invalid coupon codes require correction or removal. |
| Failed attempts and zero totals | A decline is an attempt outcome. The order remains unpaid until payment succeeds or time expires. A zero-total order uses the same local simulator so completion and confirmation follow one rule. |
| Counter meanings | Treat completed and abandoned as historical event counts under FR-012. Start from the supplied values. The counters do not determine coupon eligibility. |
| Recovery and usability targets | Five seconds for expiry reconciliation, 60 seconds for recovered confirmation delivery, and the two viewport widths are proposed local acceptance targets. The ten-minute payment window comes from the assessment. |

**Scope boundary.** The assessment excludes registration, authentication, access management, customer and product management, partial refunds, real payment processing, and deployment. Email and refunds are simulated locally. Fulfilment, shipping charges, and physical returns are outside the proposed first release.
