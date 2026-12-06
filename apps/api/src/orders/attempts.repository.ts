import { Injectable } from "@nestjs/common";
import { ClientSession } from "mongodb";
import { Mongo } from "../db/mongo.module";
import { AttemptRecord, publicAttempt } from "./attempt.record";
import { digest, sameIntent } from "./idempotency";
import { invalid } from "../http/problem.filter";
export function simulation(body: unknown, kind: "payment" | "refund"): string {
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).length !== 1 ||
    !("simulate" in body) ||
    !["success", kind === "payment" ? "decline" : "fail"].includes(
      String(body.simulate),
    )
  )
    invalid("Submit only a supported simulation outcome.");
  return String(body.simulate);
}
export const financialDigest = (
  kind: string,
  reference: string,
  simulate: string,
) => digest({ kind, reference, simulate });
@Injectable()
export class AttemptsRepository {
  constructor(private readonly mongo: Mongo) {}
  async replay(
    reference: string,
    kind: "payment" | "refund",
    key: string,
    requestDigest: string,
    session?: ClientSession,
  ) {
    const a = await this.mongo
      .collection<AttemptRecord>("attempts")
      .findOne({ orderReference: reference, kind, key }, { session });
    if (!a) return undefined;
    sameIntent(a.requestDigest, requestDigest);
    return publicAttempt(a);
  }
}
