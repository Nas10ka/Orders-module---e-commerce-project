import { Controller, Get, Headers } from "@nestjs/common";
import { CustomerScope } from "../http/customer-scope";
import { HistoryQuery } from "./history.query";
@Controller("orders")
export class HistoryController {
  constructor(
    private readonly scope: CustomerScope,
    private readonly history: HistoryQuery,
  ) {}
  @Get() async list(@Headers("x-customer-email") email: unknown) {
    return this.history.list((await this.scope.resolve(email))._id);
  }
}
