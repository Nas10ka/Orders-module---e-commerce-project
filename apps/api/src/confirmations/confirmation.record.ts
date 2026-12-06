import { Checkout } from "../checkout/checkout.record";
import { OrderRecord } from "../orders/order.record";
import { AttemptRecord } from "../orders/attempt.record";
export interface ConfirmationPayload {
  orderReference: string;
  recipient: string;
  paymentId: string;
  paidAt: Date;
  checkout: Checkout;
}
export interface ConfirmationRecord {
  _id: string;
  payload: ConfirmationPayload;
  state: "pending" | "leased" | "delivered";
  attemptCount: number;
  nextAttemptAt: Date;
  leaseToken?: string;
  leaseUntil?: Date;
  deliveredAt?: Date;
  lastError?: string;
}
export function confirmation(
  order: OrderRecord,
  payment: AttemptRecord,
): ConfirmationRecord {
  return {
    _id: order._id,
    payload: {
      orderReference: order._id,
      recipient: order.checkout.customer.email,
      paymentId: payment._id,
      paidAt: payment.recordedAt,
      checkout: order.checkout,
    },
    state: "pending",
    attemptCount: 0,
    nextAttemptAt: payment.recordedAt,
  };
}
