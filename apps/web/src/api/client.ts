import { useDraft } from "../state/checkout-draft";
export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public review?: Review,
  ) {
    super(message);
  }
}
export interface Line {
  productId: string;
  name: string;
  shortDescription: string;
  category: string | null;
  quantity: number;
  reservedQuantity: number;
  backorderedQuantity: number;
  unitPriceMinor: number;
  subtotalMinor: number;
  discountMinor: number;
  vatMinor: number;
  totalMinor: number;
}
export interface Checkout {
  customer: { email: string; deliveryCountry: string; orderCurrency: string };
  coupon: {
    code: string;
    discountPercentage: string;
    category: string | null;
  } | null;
  vatRatePercent: number;
  lines: Line[];
  subtotalMinor: number;
  discountMinor: number;
  vatMinor: number;
  totalMinor: number;
}
export interface Review {
  reviewToken: string;
  checkout: Checkout;
}
export interface Attempt {
  id: string;
  outcome: string;
  amountMinor: number;
  currency: string;
  recordedAt: string;
  paymentId?: string;
}
export interface ConfirmationStatus {
  status: "pending" | "delivered";
  recipient: string;
  attemptCount: number;
  nextAttemptAt: string;
  deliveredAt: string | null;
  lastError: string | null;
}
export interface MailboxReceipt {
  orderReference: string;
  recipient: string;
  subject: string;
  paymentId: string;
  paidAt: string;
  deliveredAt: string;
  checkout: Checkout;
}
export interface Detail {
  reference: string;
  createdAt: string;
  expiresAt: string;
  checkout: Checkout;
  orderStatus: string;
  paymentStatus: string;
  availableActions: string[];
  lastPaymentAttempt: Attempt | null;
  payment: Attempt | null;
  lastRefundAttempt: Attempt | null;
  refund: Attempt | null;
  confirmation: ConfirmationStatus | null;
}
export async function api<T>(
  path: string,
  body?: unknown,
  operation?: string,
): Promise<T> {
  const draft = useDraft.getState(),
    epoch = draft.epoch;
  const intent = operation ? draft.intent(operation, body) : undefined;
  const response = await fetch("/api" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...(draft.email ? { "X-Customer-Email": draft.email } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(intent ? { "Idempotency-Key": intent.key } : {}),
    },
    body:
      intent?.body ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  if (useDraft.getState().epoch !== epoch)
    throw new ApiError("STALE_OWNER", "Customer selection changed.");
  const result = await response.json();
  if (!response.ok) {
    if (operation && response.status !== 503)
      useDraft.getState().complete(operation);
    throw new ApiError(
      result.code,
      [
        result.message,
        ...(result.issues || []).map(
          (i: { message: string; productId?: string }) =>
            `${i.productId ? i.productId + ": " : ""}${i.message}`,
        ),
      ].join(" "),
      result.review,
    );
  }
  if (operation) useDraft.getState().complete(operation);
  return result as T;
}
