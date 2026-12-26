import { type ClsService } from 'nestjs-cls';
import { type RequestContextStore } from '../../../core/context/request-context';
import { MockMessagingProvider } from '../providers/mock/mock-messaging.provider';
import { type MessageLogService } from '../services/message-log.service';
import { type MessageSender } from '../services/message-sender.service';
import { type MessageTemplatesService } from '../services/message-templates.service';
import { type MessagingService } from '../services/messaging.service';
import { MessagingProcessor } from './messaging.processor';

const JOB = { messageId: 'sms-1', values: { code: '123456' } };
const LOG = { id: 'sms-1', channel: 'SMS', templateEvent: 'OTP', locale: 'en', status: 'QUEUED' };

describe('MessagingProcessor', () => {
  let deliver: jest.Mock;
  let find: jest.Mock;
  let findActive: jest.Mock;
  let messaging: Record<
    'sendFallback' | 'isFallbackCancelled' | 'scheduleDeliveryCheck',
    jest.Mock
  >;
  const processor = (capabilities: object = {}) => {
    const provider = new MockMessagingProvider();
    Object.assign(provider.capabilities, capabilities);
    return new MessagingProcessor(
      provider,
      { deliver } as unknown as MessageSender,
      messaging as unknown as MessagingService,
      { findActive } as unknown as MessageTemplatesService,
      { find } as unknown as MessageLogService,
      {} as ClsService<RequestContextStore>,
    );
  };

  beforeEach(() => {
    deliver = jest.fn().mockResolvedValue({ log: LOG, status: 'SENT', mayFallBack: true });
    find = jest.fn().mockResolvedValue({ ...LOG, status: 'SENT' });
    findActive = jest.fn().mockResolvedValue({ body: '{{code}}' });
    messaging = {
      sendFallback: jest.fn().mockResolvedValue('wa-1'),
      isFallbackCancelled: jest.fn().mockResolvedValue(false),
      scheduleDeliveryCheck: jest.fn(),
    };
  });

  it('looks again later at an SMS the provider accepted', async () => {
    await processor().send(JOB, false);
    expect(messaging.scheduleDeliveryCheck).toHaveBeenCalledWith(JOB, 120);
    expect(messaging.sendFallback).not.toHaveBeenCalled();
  });

  it('does not take silence for failure when the provider sends no reports', async () => {
    await processor({ deliveryReports: false }).send(JOB, false);
    expect(messaging.scheduleDeliveryCheck).not.toHaveBeenCalled();
    expect(messaging.sendFallback).not.toHaveBeenCalled();
  });

  it('tries WhatsApp at once when the SMS failed', async () => {
    deliver.mockResolvedValue({ log: LOG, status: 'FAILED', mayFallBack: true });
    await processor().send(JOB, true);
    expect(messaging.sendFallback).toHaveBeenCalledWith(LOG, JOB.values);
  });

  it('never falls back from WhatsApp or for a wrong number', async () => {
    deliver.mockResolvedValueOnce({
      log: { ...LOG, channel: 'WHATSAPP' },
      status: 'FAILED',
      mayFallBack: true,
    });
    await processor().send(JOB, true);
    deliver.mockResolvedValueOnce({ log: LOG, status: 'FAILED', mayFallBack: false });
    await processor().send(JOB, true);
    expect(messaging.sendFallback).not.toHaveBeenCalled();
  });

  it.each([
    ['SENT', 1],
    ['UNDELIVERED', 1],
    ['FAILED', 1],
    ['DELIVERED', 0],
  ])('after the wait, an SMS in %s sends %i WhatsApp message(s)', async (status, times) => {
    find.mockResolvedValue({ ...LOG, status });
    await processor().checkDelivery(JOB);
    expect(messaging.sendFallback).toHaveBeenCalledTimes(times);
  });

  it('does not fall back when the code was used, or WhatsApp is off', async () => {
    messaging.isFallbackCancelled.mockResolvedValueOnce(true);
    await processor().checkDelivery(JOB);
    findActive.mockResolvedValueOnce(null);
    await processor().checkDelivery(JOB);
    await processor({ whatsapp: false }).checkDelivery(JOB);
    expect(messaging.sendFallback).not.toHaveBeenCalled();
  });
});
