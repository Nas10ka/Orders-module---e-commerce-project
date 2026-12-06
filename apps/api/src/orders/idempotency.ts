import { createHash } from "node:crypto";
import { invalid, Problem } from "../http/problem.filter";
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object")
    return (
      "{" +
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => JSON.stringify(k) + ":" + canonical(v))
        .join(",") +
      "}"
    );
  return JSON.stringify(value);
}
export const digest = (value: unknown) =>
  createHash("sha256").update(canonical(value)).digest("hex");
export function sameIntent(saved: string, requested: string): void {
  if (saved !== requested)
    throw new Problem(
      409,
      "IDEMPOTENCY_MISMATCH",
      "This key already belongs to a different request.",
    );
}
export function requireKey(key: unknown): string {
  if (typeof key !== "string" || !key.trim() || key.length > 200)
    invalid("Provide an Idempotency-Key.", "Idempotency-Key");
  return key;
}
