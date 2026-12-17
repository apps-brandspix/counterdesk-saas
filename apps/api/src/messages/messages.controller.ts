import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { TenantAuthGuard, type TenantRequest } from '../auth/guards/tenant-auth.guard.js';
import {
  RequireTenantPermission,
  TenantPermissionGuard,
} from '../auth/guards/tenant-permission.guard.js';
import { RateLimit, RateLimitGuard } from '../common/guards/rate-limit.guard.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import type { TemplateKey } from '../db/collections.js';
import { MessagesService } from './messages.service.js';

const templateKeySchema = z.enum(['confirm', 'reminder', 'status', 'thanks']);

const updateTemplateSchema = z.object({
  body: z.string().min(1).max(1000),
});

const renderSchema = z.object({
  template_key: templateKeySchema,
  customer_id: z.string().uuid().optional(),
  appointment_id: z.string().uuid().optional(),
  card_id: z.string().uuid().optional(),
  ref_type: z.enum(['appointment', 'service_card']).optional(),
  ref_id: z.string().uuid().optional(),
});

const openedSchema = z.object({
  customer_id: z.string().uuid().optional(),
  template_key: z.enum(['confirm', 'reminder', 'status', 'thanks', 'custom']),
  appointment_id: z.string().uuid().optional(),
  card_id: z.string().uuid().optional(),
  ref_type: z.enum(['appointment', 'service_card']).optional(),
  ref_id: z.string().uuid().optional(),
  body: z.string().max(2000).optional(),
});

@Controller('api/v1/messages')
@UseGuards(TenantAuthGuard, TenantPermissionGuard, RateLimitGuard)
@RateLimit({ max: 120, windowSec: 60, keyBy: 'user' })
export class MessagesController {
  constructor(@Inject(MessagesService) private readonly messages: MessagesService) {}

  @Get('templates')
  @RequireTenantPermission('templates.view')
  listTemplates(@Req() req: TenantRequest) {
    return this.messages.listTemplates(req.tenantAuth!.tenantId);
  }

  @Put('templates/:key')
  @RequireTenantPermission('templates.edit')
  updateTemplate(
    @Req() req: TenantRequest,
    @Param('key') key: TemplateKey,
    @Body(new ZodValidationPipe(updateTemplateSchema)) body: z.infer<typeof updateTemplateSchema>,
  ) {
    return this.messages.updateTemplate(req.tenantAuth!.tenantId, key, body.body);
  }

  @Post('render')
  @HttpCode(200)
  @RequireTenantPermission('messages.open_whatsapp')
  render(
    @Req() req: TenantRequest,
    @Body(new ZodValidationPipe(renderSchema)) body: z.infer<typeof renderSchema>,
  ) {
    return this.messages.renderMessage(req.tenantAuth!, body);
  }

  @Post('opened')
  @HttpCode(201)
  @RequireTenantPermission('messages.open_whatsapp')
  opened(
    @Req() req: TenantRequest,
    @Body(new ZodValidationPipe(openedSchema)) body: z.infer<typeof openedSchema>,
  ) {
    return this.messages.logOpened(req.tenantAuth!, body);
  }

  @Get('log')
  @RequireTenantPermission('messages.open_whatsapp')
  listLog(@Req() req: TenantRequest) {
    return this.messages.listLog(req.tenantAuth!.tenantId);
  }
}
