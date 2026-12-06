# Orders module planning inputs

The product decisions and acceptance cases live in the [feature specification](spec.md). This handoff records the requested technology choices and the evidence the assessment expects from the eventual application.

## Technology constraints

| Area | Direction | Reason or condition |
| --- | --- | --- |
| Backend | Use Node.js with TypeScript and NestJS. | The assessment specifies Node.js and TypeScript. The project owner selected NestJS. |
| Storage | Use MongoDB. | The owner selected MongoDB when persistence is needed. Order history, deadlines, refunds, and pending confirmations must survive a restart and be shared across instances. |
| Frontend | Use React and Tailwind CSS. | The assessment specifies React. The owner selected Tailwind CSS for styling. |
| Client state | Use Zustand if separate screens need shared client state. | A basket edited across catalogue and checkout is a candidate. A draft held by one flow can use local React state. The backend owns recorded prices, deadlines, payments, and refunds. |

## Proposed local design

- **Order creation and payment.** Have NestJS calculate prices and validate coupon eligibility from stored records. Create the order and reserve on-hand units together. Accept a stable identifier for each creation attempt so a lost response can be retried. Scope order lookups and payment or refund updates to the selected sample customer. Use conditional updates for competing payments or refunds. Record a successful payment, consume its reservation, update the completed count, and record the pending confirmation together. A local single-node MongoDB replica set supports transactions spanning those records. [MongoDB transactions](https://www.mongodb.com/docs/manual/core/transactions/)
- **Expiry.** Store a fixed deadline when the order is created. A background worker expires overdue unpaid orders, releases their reserved units, and increments the abandoned count once. The payment path checks the same deadline. After a restart, the worker catches up automatically. Keep expired orders available to history.
- **Confirmation.** Record a pending confirmation in the same transaction as successful payment. An independent worker claims it, writes to a local mailbox, and retries temporary failures with a delay. Give the mailbox entry a unique order reference so retrying after a crash produces one visible receipt. A second worker must be able to resume a claim after the first stops.
- **Sample data.** Map the existing customer country, currency, counters, and coupons, and the product stock, backorder permission, category, and optional currency prices from assessment §§6.1–6.2. If the original records arrive, use them. Otherwise, seed documented fictional examples once and preserve subsequent orders and stock changes on restart.

## Evidence for the eventual assessment submission

| Assessment section | Expected evidence |
| --- | --- |
| §8.1–8.2 | Repository link, local prerequisites, configuration, sample data, and commands to start and test the app. |
| §8.3 | High-level production architecture diagram showing components, responsibilities, communication, and data flow. Identify locally implemented components, simulations, and production additions. |
| §8.4 | Brief reasons for technology and architecture choices, accepted business assumptions, and known limitations. |
| §8.5 | Automated tests selected for business risk. Cover mixed-category pricing, coupon reuse, competing reservations, payment at the deadline, refunds without restocking, duplicate refunds, order access under a different sample email, and recovery of a pending confirmation. |
| §8.6 | Concise production-readiness notes covering concurrent users and instances, independent worker scaling, recovery, and operating the real integrations. |
| §4 and §8.7 | Describe actual AI assistance and include representative examples where available. This specification’s gap analysis and VAT lookup are examples from this stage. |

The assessment calls for a local application and allows simulated infrastructure. Actual hosting and cloud provisioning are outside its scope. [Source assessment](../../Full-Stack%20Engineering%20Assessment.pdf)
