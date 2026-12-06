import { randomInt } from "node:crypto";
import { Checkout } from "../checkout/checkout.record";
export const generateOrderReference = () =>
  String(randomInt(10_000_000, 100_000_000));
export type OrderStatus =
  | "awaiting_payment"
  | "confirmed"
  | "expired"
  | "refunded";
export interface OrderRecord {
  _id: string;
  customerId: string;
  creationKey: string;
  requestDigest: string;
  createdAt: Date;
  expiresAt: Date;
  checkout: Checkout;
  orderStatus: OrderStatus;
  revision: number;
  expiredAt?: Date;
  lastPaymentAttemptId?: string;
  paymentId?: string;
  lastRefundAttemptId?: string;
  refundId?: string;
}
export const createdOrder = (o: OrderRecord) => ({
  reference: o._id,
  createdAt: o.createdAt.toISOString(),
  expiresAt: o.expiresAt.toISOString(),
});
export function lifecycle(o: OrderRecord, now: number) {
  const orderStatus =
    o.orderStatus === "awaiting_payment" && o.expiresAt.getTime() <= now
      ? "expired"
      : o.orderStatus;
  const paymentStatus = {
    awaiting_payment: "unpaid",
    confirmed: "paid",
    expired: "expired",
    refunded: "refunded",
  }[orderStatus];
  return {
    orderStatus,
    paymentStatus,
    availableActions:
      orderStatus === "awaiting_payment"
        ? ["pay"]
        : orderStatus === "confirmed"
          ? ["refund"]
          : [],
  };
}
