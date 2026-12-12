import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { BillingController } from './billing.controller.js';
import { BillingService } from './billing.service.js';
import { PaymentGatewayService } from './payment-gateway.service.js';
import {
  BILLING_WEBHOOKS_QUEUE,
  BillingWebhookWorker,
  WebhookProcessorService,
} from './webhook-processor.service.js';
import { WebhooksController } from './webhooks.controller.js';

@Module({
  imports: [BullModule.registerQueue({ name: BILLING_WEBHOOKS_QUEUE })],
  controllers: [BillingController, WebhooksController],
  providers: [
    PaymentGatewayService,
    WebhookProcessorService,
    BillingWebhookWorker,
    BillingService,
  ],
  exports: [BillingService, WebhookProcessorService, PaymentGatewayService],
})
export class BillingModule {}
