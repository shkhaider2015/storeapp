import { MessageChannel, MessageEvent } from '@storeapp/shared';
import { messageTemplateSchema } from './message-template';
import { testT } from './test-translator';

const base = { subject: '', providerTemplateRef: '', isActive: true };

describe('messageTemplateSchema', () => {
  const sms = messageTemplateSchema(testT, {
    event: MessageEvent.OTP,
    channel: MessageChannel.SMS,
  });
  const email = messageTemplateSchema(testT, {
    event: MessageEvent.EMAIL_VERIFY,
    channel: MessageChannel.EMAIL,
  });

  it('needs the placeholder the message is about', () => {
    expect(sms.isValidSync({ ...base, body: '{{code}} is your code' })).toBe(true);
    expect(sms.isValidSync({ ...base, body: 'Your code' })).toBe(false);
  });

  it('refuses unknown and broken placeholders, also in the subject', () => {
    expect(sms.isValidSync({ ...base, body: '{{code}} {{price}}' })).toBe(false);
    expect(sms.isValidSync({ ...base, body: '{{code}} {{brand' })).toBe(false);
    expect(email.isValidSync({ ...base, subject: '{{code}}', body: '{{link}}' })).toBe(false);
  });

  it('needs a subject for emails only', () => {
    expect(email.isValidSync({ ...base, body: '{{link}}' })).toBe(false);
    expect(email.isValidSync({ ...base, subject: 'Hello', body: '{{link}}' })).toBe(true);
  });

  it('keeps text messages short', () => {
    expect(sms.isValidSync({ ...base, body: `{{code}}${'a'.repeat(300)}` })).toBe(false);
  });
});
