import {
  Body,
  Controller,
  Delete,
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
import { RateLimit, RateLimitGuard } from '../common/guards/rate-limit.guard.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { TenantAuthGuard, type TenantRequest } from '../auth/guards/tenant-auth.guard.js';
import {
  RequireTenantPermission,
  TenantPermissionGuard,
} from '../auth/guards/tenant-permission.guard.js';
import { MessagesService, type TemplateKey } from './messages.service.js';

const templateKeySchema = z.enum(['confirm', 'reminder', 'status', 'thanks']);

const updateTemplateSchema = z.object({
  body: z.string().min(1).max(1000),
});

const renderMessageSchema = z.object({
  template_key: templateKeySchema,
  ref_type: z.enum(['appointment', 'service_card']),
  ref_id: z.string().uuid(),
  custom_text: z.string().max(1000).optional(),
});

const openedMessageSchema = z.object({
  ref_type: z.enum(['appointment', 'service_card']),
  ref_id: z.string().uuid(),
  template_key: templateKeySchema,
  body: z.string().min(1).max(1000),
});

@Controller('api/v1')
@UseGuards(RateLimitGuard, TenantAuthGuard, TenantPermissionGuard)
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
  upsertTemplate(
    @Req() req: TenantRequest,
    @Param('key', new ZodValidationPipe(templateKeySchema)) key: TemplateKey,
    @Body(new ZodValidationPipe(updateTemplateSchema)) body: z.infer<typeof updateTemplateSchema>,
  ) {
    return this.messages.upsertTemplate(req.tenantAuth!.tenantId, key, body.body);
  }

  @Delete('templates/:key')
  @RequireTenantPermission('templates.edit')
  resetTemplate(
    @Req() req: TenantRequest,
    @Param('key', new ZodValidationPipe(templateKeySchema)) key: TemplateKey,
  ) {
    return this.messages.resetTemplate(req.tenantAuth!.tenantId, key);
  }

  @Post('messages/render')
  @HttpCode(200)
  @RequireTenantPermission('messages.open_whatsapp')
  renderMessage(
    @Req() req: TenantRequest,
    @Body(new ZodValidationPipe(renderMessageSchema)) body: z.infer<typeof renderMessageSchema>,
  ) {
    return this.messages.renderForRecord({
      tenantId: req.tenantAuth!.tenantId,
      userId: req.tenantAuth!.userId,
      scope: req.tenantAccessScope ?? 'all',
      templateKey: body.template_key,
      refType: body.ref_type,
      refId: body.ref_id,
      customText: body.custom_text,
    });
  }

  @Post('messages/opened')
  @RequireTenantPermission('messages.open_whatsapp')
  logOpened(
    @Req() req: TenantRequest,
    @Body(new ZodValidationPipe(openedMessageSchema)) body: z.infer<typeof openedMessageSchema>,
  ) {
    return this.messages.logOpened({
      tenantId: req.tenantAuth!.tenantId,
      userId: req.tenantAuth!.userId,
      scope: req.tenantAccessScope ?? 'all',
      refType: body.ref_type,
      refId: body.ref_id,
      templateKey: body.template_key,
      body: body.body,
    });
  }
}
