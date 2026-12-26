import { type SettingsService } from '../../settings/settings.service';
import { MessageRejectedError } from '../providers/messaging-provider.interface';
import { type MessageLogService } from './message-log.service';
import { MessageSender } from './message-sender.service';
import { type MessageTemplatesService } from './message-templates.service';

const JOB = { messageId: 'log-1', values: { code: '123456', minutes: '5' } };

describe('MessageSender', () => {
  let logs: Record<'find' | 'recordAttempt' | 'recordSent' | 'recordFailure', jest.Mock>;
  let findActive: jest.Mock;
  let send: jest.Mock;
  let sender: MessageSender;
  const log = (overrides: object = {}) => ({
    id: 'log-1',
    channel: 'SMS',
    recipient: '+923001234567',
    templateEvent: 'OTP',
    locale: 'ur',
    status: 'QUEUED',
    createdAt: new Date(),
    ...overrides,
  });
  const deliver = (lastAttempt = false) => sender.deliver(JOB, { name: 'mock', send }, lastAttempt);

  beforeEach(() => {
    logs = {
      find: jest.fn().mockResolvedValue(log()),
      recordAttempt: jest.fn(),
      recordSent: jest.fn().mockResolvedValue('SENT'),
      recordFailure: jest.fn(),
    };
    findActive = jest
      .fn()
      .mockResolvedValue({ subject: null, body: '{{code}} {{brand}}', providerTemplateRef: null });
    send = jest.fn().mockResolvedValue({ providerMessageId: 'p-1' });
    sender = new MessageSender(
      logs as unknown as MessageLogService,
      { findActive } as unknown as MessageTemplatesService,
      {
        get: jest.fn().mockResolvedValue({ brandNameEn: 'Storeapp', brandNameUr: 'اسٹور ایپ' }),
      } as unknown as SettingsService,
    );
  });

  it('sends the text in the customer\u2019s language and logs it without the code', async () => {
    await expect(deliver()).resolves.toMatchObject({ status: 'SENT', mayFallBack: true });
    expect(findActive).toHaveBeenCalledWith('OTP', 'SMS', 'ur');
    expect(send).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ text: '123456 اسٹور ایپ', templateVariables: ['123456'] }),
    );
    expect(JSON.stringify(logs.recordAttempt.mock.calls)).not.toContain('123456');
    expect(logs.recordSent).toHaveBeenCalledWith('log-1', 'mock', 'p-1');
  });

  it('does nothing for a message that is gone or already sent', async () => {
    logs.find.mockResolvedValueOnce(null).mockResolvedValueOnce(log({ status: 'SENT' }));
    await expect(deliver()).resolves.toMatchObject({ log: null });
    await expect(deliver()).resolves.toMatchObject({ log: null });
    expect(send).not.toHaveBeenCalled();
  });

  it('does not send a code that has expired in the queue', async () => {
    logs.find.mockResolvedValue(log({ createdAt: new Date(Date.now() - 301_000) }));
    await expect(deliver()).resolves.toMatchObject({ status: 'FAILED', mayFallBack: false });
    expect(send).not.toHaveBeenCalled();
    expect(logs.recordFailure).toHaveBeenCalledWith(
      'log-1',
      expect.objectContaining({ code: 'EXPIRED' }),
    );
  });

  it('retries an outage, and records it on the last attempt', async () => {
    send.mockRejectedValue(new Error('ECONNRESET'));
    await expect(deliver()).rejects.toThrow('ECONNRESET');
    expect(logs.recordFailure).not.toHaveBeenCalled();
    await expect(deliver(true)).resolves.toMatchObject({ status: 'FAILED', mayFallBack: true });
  });

  it('gives up at once on a refusal, and on every channel for a wrong number', async () => {
    send.mockRejectedValue(new MessageRejectedError('21610', 'opted out'));
    await expect(deliver()).resolves.toMatchObject({ status: 'FAILED', mayFallBack: true });
    send.mockRejectedValue(new MessageRejectedError('21211', 'wrong number', true));
    await expect(deliver()).resolves.toMatchObject({ status: 'FAILED', mayFallBack: false });
  });
});
