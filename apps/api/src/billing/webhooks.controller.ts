import { Body, Controller, Headers, HttpCode, Inject, Post, Req } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { BillingService } from './billing.service.js';

@Controller('webhooks')
export class WebhooksController {
  constructor(@Inject(BillingService) private readonly billing: BillingService) {}

  @Post('razorpay')
  @HttpCode(200)
  razorpay(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-razorpay-signature') signature: string | undefined,
    @Body() payload: Record<string, unknown>,
  ) {
    const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(payload ?? {}), 'utf8');
    return this.billing.processWebhook({
      provider: 'razorpay',
      rawBody,
      signatureHeader: signature,
      payload: payload ?? {},
    });
  }

  @Post('stripe')
  @HttpCode(200)
  stripe(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature: string | undefined,
    @Body() payload: Record<string, unknown>,
  ) {
    const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(payload ?? {}), 'utf8');
    return this.billing.processWebhook({
      provider: 'stripe',
      rawBody,
      signatureHeader: signature,
      payload: payload ?? {},
    });
  }
}
