import { Body, Controller, Headers, Post, Res } from "@nestjs/common";
import { CreateOrderService } from "./create-order.service";
@Controller("orders")
export class CreateOrderController {
  constructor(private readonly orders: CreateOrderService) {}
  @Post() async create(
    @Headers("x-customer-email") email: unknown,
    @Headers("idempotency-key") key: unknown,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: { status: (n: number) => void },
  ) {
    const r = await this.orders.create(email, body, key);
    res.status(r.replay ? 200 : 201);
    return r.result;
  }
}
