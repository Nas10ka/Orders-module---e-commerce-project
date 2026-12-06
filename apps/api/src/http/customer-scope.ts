import { Injectable } from "@nestjs/common";
import { ClientSession } from "mongodb";
import { Mongo } from "../db/mongo.module";
import { CustomerRecord } from "../customers/customer.record";
import { Problem } from "./problem.filter";
@Injectable()
export class CustomerScope {
  constructor(private readonly mongo: Mongo) {}
  async resolve(email: unknown, session?: ClientSession) {
    if (
      typeof email !== "string" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    )
      throw new Problem(
        400,
        "INVALID_CUSTOMER_EMAIL",
        "Enter a valid sample customer email.",
        {
          issues: [
            { field: "email", message: "Enter a valid sample customer email." },
          ],
        },
      );
    const customer = await this.mongo
      .collection<CustomerRecord>("customers")
      .findOne({ emailKey: email.trim().toLowerCase() }, { session });
    if (!customer)
      throw new Problem(
        404,
        "CUSTOMER_NOT_FOUND",
        "Sample customer not found.",
      );
    return customer;
  }
}
