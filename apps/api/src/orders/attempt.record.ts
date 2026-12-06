export interface AttemptRecord {
  _id: string;
  orderReference: string;
  kind: "payment" | "refund";
  key: string;
  requestDigest: string;
  outcome: "succeeded" | "declined" | "failed";
  amountMinor: number;
  currency: string;
  recordedAt: Date;
  paymentId?: string;
}
export function publicAttempt(a: AttemptRecord) {
  return {
    id: a._id,
    orderReference: a.orderReference,
    outcome: a.outcome,
    amountMinor: a.amountMinor,
    currency: a.currency,
    recordedAt: a.recordedAt.toISOString(),
    ...(a.paymentId ? { paymentId: a.paymentId } : {}),
  };
}
