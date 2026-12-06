import request from "supertest";
import { randomUUID } from "node:crypto";
import { Harness } from "./replica-set";
export const alex = "alex@example.test",
  bea = "bea@example.test";
export const worked = {
  items: [
    { productId: "chair", quantity: 2 },
    { productId: "radio", quantity: 1 },
  ],
  couponCode: "FURN10",
};
export const one = (id = "lamp", quantity = 1) => ({
  items: [{ productId: id, quantity }],
});
export function http(h: Harness) {
  return request(h.app.getHttpServer());
}
export function review(h: Harness, body: unknown = worked, email = alex) {
  return http(h)
    .post("/api/order-reviews")
    .set("X-Customer-Email", email)
    .send(body as object);
}
export function place(
  h: Harness,
  body: unknown,
  key: string = randomUUID(),
  email = alex,
) {
  return http(h)
    .post("/api/orders")
    .set("X-Customer-Email", email)
    .set("Idempotency-Key", key)
    .send(body as object);
}
export async function create(h: Harness, body: unknown = worked, email = alex) {
  const r = await review(h, body, email);
  expect(r.status).toBe(200);
  const input = { ...(body as object), reviewToken: r.body.reviewToken };
  const key: string = randomUUID();
  const c = await place(h, input, key, email);
  expect(c.status).toBe(201);
  return { ...c.body, input, key, checkout: r.body.checkout };
}
export function financial(
  h: Harness,
  reference: string,
  kind = "payments",
  simulate = "success",
  key: string = randomUUID(),
  email = alex,
) {
  return http(h)
    .post(`/api/orders/${reference}/${kind}`)
    .set("X-Customer-Email", email)
    .set("Idempotency-Key", key)
    .send({ simulate });
}
