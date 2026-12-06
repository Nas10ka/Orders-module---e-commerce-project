import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Param,
  Post,
} from "@nestjs/common";
import { PaymentService } from "./payment.service";
@Controller("orders")
export class PaymentsController {
  constructor(private readonly payment: PaymentService) {}
  @Post(":reference/payments")
  @HttpCode(200)
  async pay(
    @Headers("x-customer-email") email: unknown,
    @Headers("idempotency-key") key: unknown,
    @Param("reference") reference: string,
    @Body() body: unknown,
  ) {
    return this.payment.pay(email, reference, body, key);
  }
}
