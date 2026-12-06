import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Param,
  Post,
} from "@nestjs/common";
import { RefundService } from "./refund.service";
@Controller("orders")
export class RefundsController {
  constructor(private readonly refunds: RefundService) {}
  @Post(":reference/refunds")
  @HttpCode(200)
  async refund(
    @Headers("x-customer-email") email: unknown,
    @Headers("idempotency-key") key: unknown,
    @Param("reference") reference: string,
    @Body() body: unknown,
  ) {
    return this.refunds.refund(email, reference, body, key);
  }
}
