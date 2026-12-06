import { Controller, Get, Headers } from "@nestjs/common";
import { CustomerScope } from "../http/customer-scope";
import { MailboxQuery } from "./mailbox.query";
@Controller("mailbox")
export class MailboxController {
  constructor(
    private readonly scope: CustomerScope,
    private readonly mailbox: MailboxQuery,
  ) {}
  @Get() async list(@Headers("x-customer-email") email: unknown) {
    return this.mailbox.list((await this.scope.resolve(email))._id);
  }
}
