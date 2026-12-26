import {
  hasTemplateProblems,
  MessageChannel,
  type MessageEvent,
  templateBodyMax,
  TemplateLimits,
  templateProblems,
} from '@storeapp/shared';
import * as yup from 'yup';
import { optionalText, requiredText, type ValidationT } from './validation';

/** Edit a customer message (`UpdateMessageTemplateDto`); the rules depend on what it is. */
export function messageTemplateSchema(
  t: ValidationT,
  { event, channel }: { event: MessageEvent; channel: MessageChannel },
) {
  return yup.object({
    subject:
      channel === MessageChannel.EMAIL
        ? requiredText(t, TemplateLimits.SUBJECT_MAX)
        : yup.string().default(''),
    body: requiredText(t, templateBodyMax(channel)).test(
      'placeholders',
      t('placeholders'),
      (value, context) => {
        const { subject } = context.parent as { subject?: string };
        return !value || !hasTemplateProblems(templateProblems(event, value, subject ?? ''));
      },
    ),
    providerTemplateRef: optionalText(t, TemplateLimits.PROVIDER_REF_MAX),
    isActive: yup.boolean().required(),
  });
}

export interface MessageTemplateValues {
  subject: string;
  body: string;
  providerTemplateRef: string;
  isActive: boolean;
}
