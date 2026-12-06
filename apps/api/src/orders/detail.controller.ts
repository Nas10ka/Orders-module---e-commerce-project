import { Controller, Get, Headers, Param } from "@nestjs/common";
import { CustomerScope } from "../http/customer-scope";
import { DetailQuery } from "./detail.query";
@Controller("orders")
export class DetailController {
  constructor(
    private readonly scope: CustomerScope,
    private readonly query: DetailQuery,
  ) {}
  @Get(":reference") async get(
    @Headers("x-customer-email") email: unknown,
    @Param("reference") reference: string,
  ) {
    return this.query.detail((await this.scope.resolve(email))._id, reference);
  }
}
