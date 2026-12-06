import { Body, Controller, Headers, HttpCode, Post } from "@nestjs/common";
import { CustomerScope } from "../http/customer-scope";
import { ReviewService } from "./review.service";
@Controller("order-reviews")
export class ReviewsController {
  constructor(
    private readonly scope: CustomerScope,
    private readonly reviews: ReviewService,
  ) {}
  @Post()
  @HttpCode(200)
  async review(
    @Headers("x-customer-email") email: unknown,
    @Body() body: unknown,
  ) {
    return this.reviews.review(await this.scope.resolve(email), body);
  }
}
