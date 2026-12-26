import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permission } from '@storeapp/shared';
import { CurrentStaff, RequirePermissions } from '../../../core/auth/auth.decorators';
import { type AuthenticatedStaff } from '../../../core/auth/authenticated-staff';
import {
  ApiEnvelopeArrayResponse,
  ApiEnvelopeResponse,
  ApiErrorResponses,
} from '../../../core/swagger/api-responses.decorator';
import {
  MessageTemplateDto,
  MessageTemplatePreviewDto,
  PreviewMessageTemplateDto,
  toMessageTemplateDto,
  UpdateMessageTemplateDto,
} from '../dto/message-template.dto';
import { MessageTemplatesService } from '../services/message-templates.service';

/** Texts of the SMS, WhatsApp messages and emails sent to customers (SUPER_ADMIN). */
@ApiTags('admin: message templates')
@Controller('admin/message-templates')
@RequirePermissions(Permission.TEMPLATES_MANAGE)
export class AdminMessageTemplatesController {
  constructor(private readonly templates: MessageTemplatesService) {}

  @Get()
  @ApiOperation({ summary: 'Every template, in both languages' })
  @ApiEnvelopeArrayResponse(MessageTemplateDto)
  @ApiErrorResponses(401, 403)
  async list(): Promise<MessageTemplateDto[]> {
    return (await this.templates.list()).map(toMessageTemplateDto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One template' })
  @ApiEnvelopeResponse(MessageTemplateDto)
  @ApiErrorResponses(400, 401, 403, 404)
  async get(@Param('id', ParseUUIDPipe) id: string): Promise<MessageTemplateDto> {
    return toMessageTemplateDto(await this.templates.get(id));
  }

  @Put(':id')
  @ApiOperation({
    summary: 'Change a template',
    description:
      'Only the placeholders in `variables` are accepted, and a code or link the message is ' +
      'about must stay in the text. Templates needed to sign in cannot be switched off (409).',
  })
  @ApiEnvelopeResponse(MessageTemplateDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateMessageTemplateDto,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<MessageTemplateDto> {
    return toMessageTemplateDto(await this.templates.update(id, body, staff.id));
  }

  @Post(':id/preview')
  @HttpCode(200)
  @ApiOperation({ summary: 'The given text with example values; nothing is saved or sent' })
  @ApiEnvelopeResponse(MessageTemplatePreviewDto)
  @ApiErrorResponses(400, 401, 403, 404)
  preview(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: PreviewMessageTemplateDto,
  ): Promise<MessageTemplatePreviewDto> {
    return this.templates.preview(id, body);
  }
}
