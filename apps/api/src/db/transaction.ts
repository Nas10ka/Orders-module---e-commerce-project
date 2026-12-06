import { ClientSession } from "mongodb";
import { Mongo } from "./mongo.module";
import { Problem } from "../http/problem.filter";
export async function transaction<T>(
  mongo: Mongo,
  decision: (session: ClientSession) => Promise<T>,
  resolve?: () => Promise<T | undefined>,
): Promise<T> {
  const session = mongo.client.startSession();
  try {
    // The driver retries complete decisions on transient conflicts and commits on unknown acknowledgements.
    return await session.withTransaction(() => decision(session), {
      readPreference: "primary",
      readConcern: { level: "snapshot" },
      writeConcern: { w: "majority" },
      timeoutMS: 15000,
    });
  } catch (error) {
    const e = error as {
      code?: number;
      hasErrorLabel?: (label: string) => boolean;
    };
    if (
      resolve &&
      (e.code === 11000 ||
        e.hasErrorLabel?.("UnknownTransactionCommitResult") ||
        !(error instanceof Problem))
    ) {
      const saved = await resolve();
      if (saved !== undefined) return saved;
      throw new Problem(
        503,
        "RETRY_SAME_KEY",
        "Outcome unavailable. Retry the original request and key.",
      );
    }
    throw error;
  } finally {
    await session.endSession();
  }
}
