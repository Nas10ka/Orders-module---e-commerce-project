import { Controller, Get, Headers } from "@nestjs/common";
import { Mongo } from "../db/mongo.module";
import { CustomerScope } from "../http/customer-scope";
import { ProductRecord } from "./product.record";
import { Problem } from "../http/problem.filter";
@Controller("catalogue")
export class CatalogueController {
  constructor(
    private readonly mongo: Mongo,
    private readonly scope: CustomerScope,
  ) {}
  @Get() async get(@Headers("x-customer-email") email?: unknown) {
    const c = email === undefined ? null : await this.scope.resolve(email);
    if (
      c &&
      (!["GB", "IE"].includes(c.deliveryCountry) ||
        !["GBP", "EUR"].includes(c.orderCurrency))
    )
      throw new Problem(
        422,
        "UNSUPPORTED_PROFILE",
        "Only GB/IE delivery and GBP/EUR orders are supported.",
      );
    const products = await this.mongo
      .collection<ProductRecord>("products")
      .find()
      .sort({ _id: 1 })
      .toArray();
    return {
      customer: c
        ? {
            email: c.email,
            deliveryCountry: c.deliveryCountry,
            orderCurrency: c.orderCurrency,
          }
        : null,
      products: products.map(({ _id, revision, ...p }) => ({ id: _id, ...p })),
    };
  }
}
