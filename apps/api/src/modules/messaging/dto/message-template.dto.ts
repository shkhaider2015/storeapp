import { ApiProperty } from '@nestjs/swagger';
import {
  type Locale,
  LOCALES,
  MESSAGE_EVENTS,
  MessageChannel,
  MessageEvent,
  type MessageVariable,
  TemplateLimits,
} from '@storeapp/shared';
import { IsBoolean } from 'class-validator';
import { NullableTextField, TextField, VersionField } from '../../../core/http/fields';
import { type MessageTemplate } from '../entities/message-template.entity';

const VARIABLES = [...new Set(Object.values(MESSAGE_EVENTS).flatMap((e) => e.variables))];

export class MessageTemplateDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: MessageEvent, enumName: 'MessageEvent' })
  event!: MessageEvent;

  @ApiProperty({ enum: MessageChannel, enumName: 'MessageChannel' })
  channel!: MessageChannel;

  @ApiProperty({ enum: LOCALES })
  locale!: Locale;

  @ApiProperty({ type: String, nullable: true, description: 'Emails only' })
  subject!: string | null;

  @ApiProperty({ description: 'Plain text with placeholders such as {{code}}' })
  body!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'WhatsApp only: the id of the approved template at the provider',
  })
  providerTemplateRef!: string | null;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ description: 'The message must stay on: customers cannot sign in without it' })
  isRequired!: boolean;

  @ApiProperty({ enum: VARIABLES, isArray: true, description: 'Placeholders the text may use' })
  variables!: MessageVariable[];

  @ApiProperty({ type: Number })
  version!: number;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}

export class PreviewMessageTemplateDto {
  @NullableTextField(TemplateLimits.SUBJECT_MAX, 'Required for emails')
  subject: string | null = null;

  @TextField(TemplateLimits.EMAIL_BODY_MAX)
  body!: string;
}

export class UpdateMessageTemplateDto extends PreviewMessageTemplateDto {
  @NullableTextField(TemplateLimits.PROVIDER_REF_MAX)
  providerTemplateRef: string | null = null;

  @ApiProperty()
  @IsBoolean()
  isActive!: boolean;

  @VersionField()
  version!: number;
}

class SmsSizeDto {
  @ApiProperty({ enum: ['GSM-7', 'UCS-2'] })
  encoding!: 'GSM-7' | 'UCS-2';

  @ApiProperty({ type: Number })
  length!: number;

  @ApiProperty({ type: Number, description: 'Text messages paid for' })
  segments!: number;
}

export class MessageTemplatePreviewDto {
  @ApiProperty({ type: String, nullable: true })
  subject!: string | null;

  @ApiProperty()
  text!: string;

  @ApiProperty({ type: String, nullable: true, description: 'Emails only' })
  html!: string | null;

  @ApiProperty({ type: SmsSizeDto, nullable: true, description: 'SMS only' })
  sms!: SmsSizeDto | null;
}

export function toMessageTemplateDto(template: MessageTemplate): MessageTemplateDto {
  const { variables, essential } = MESSAGE_EVENTS[template.event];
  return {
    id: template.id,
    event: template.event,
    channel: template.channel,
    locale: template.locale,
    subject: template.subject,
    body: template.body,
    providerTemplateRef: template.providerTemplateRef,
    isActive: template.isActive,
    isRequired: essential && template.channel !== MessageChannel.WHATSAPP,
    variables: [...variables],
    version: template.version,
    updatedAt: template.updatedAt,
  };
}
