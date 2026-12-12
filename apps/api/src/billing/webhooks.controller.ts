import {
  Controller,
  Headers,
  HttpCode,
  Inject,
  Post,
  Req,
  type RawBodyRequest,
} from '@nestjs/common';
import type { Request } from 'express';
import { WebhookProcessorService } from './webhook-processor.service.js';

@Controller(['webhooks', 'api/webhooks'])
export class WebhooksController {
  constructor(@Inject(WebhookProcessorService) private readonly webhooks: WebhookProcessorService) {}

  @Post('razorpay')
  @HttpCode(200)
  handleRazorpay(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-razorpay-signature') signature: string | undefined,
  ) {
    const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}), 'utf8');
    return this.webhooks.ingest({
      provider: 'razorpay',
      rawBody,
      signatureHeader: signature ?? '',
      payload: (req.body ?? {}) as Record<string, unknown>,
    });
  }

  @Post('stripe')
  @HttpCode(200)
  handleStripe(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature: string | undefined,
  ) {
    const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}), 'utf8');
    return this.webhooks.ingest({
      provider: 'stripe',
      rawBody,
      signatureHeader: signature ?? '',
      payload: (req.body ?? {}) as Record<string, unknown>,
    });
  }
}
