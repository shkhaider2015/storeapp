import { StaffUserStatus } from '@storeapp/shared';
import { type ClsService } from 'nestjs-cls';
import { type AppConfig } from '../../../core/config/app-config.service';
import { type RequestContextStore } from '../../../core/context/request-context';
import { StaffEmailTemplate } from '../../../i18n/staff-emails';
import { type MessageLogService } from '../../messaging/services/message-log.service';
import { type MessageSender } from '../../messaging/services/message-sender.service';
import { type SettingsService } from '../../settings/settings.service';
import { type StaffService } from '../../staff/services/staff.service';
import { MockEmailProvider } from '../providers/mock/mock-email.provider';
import { type StaffEmailJob } from '../services/email.service';
import { EmailProcessor } from './email.processor';

describe('EmailProcessor.sendStaffEmail', () => {
  const contact = {
    email: 'ayesha@example.com',
    fullName: 'Ayesha <Khan>',
    preferredLocale: 'ur',
    status: StaffUserStatus.INVITED,
  };
  let findContact: jest.Mock;
  let logs: Record<'create' | 'recordAttempt' | 'recordSent', jest.Mock>;
  let provider: MockEmailProvider;
  let processor: EmailProcessor;
  const job = (overrides: Partial<StaffEmailJob> = {}): StaffEmailJob => ({
    messageId: 'message-1',
    template: StaffEmailTemplate.INVITE,
    staffUserId: 'user-1',
    token: 'tok_abc',
    ...overrides,
  });

  beforeEach(() => {
    findContact = jest.fn().mockResolvedValue(contact);
    logs = { create: jest.fn(), recordAttempt: jest.fn(), recordSent: jest.fn() };
    provider = new MockEmailProvider();
    processor = new EmailProcessor(
      provider,
      { findContact } as unknown as StaffService,
      {
        get: jest.fn().mockResolvedValue({ brandNameEn: 'Storeapp', brandNameUr: 'اسٹور ایپ' }),
      } as unknown as SettingsService,
      { get: () => 'https://shop.example' } as unknown as AppConfig,
      {} as MessageSender,
      logs as unknown as MessageLogService,
      {} as ClsService<RequestContextStore>,
    );
  });

  it('renders in the staff member\u2019s language, with the token only in the link fragment', async () => {
    await expect(processor.sendStaffEmail(job())).resolves.toMatchObject({ sent: true });
    const [sent] = provider.outbox();
    expect(sent).toMatchObject({ to: contact.email, locale: 'ur' });
    expect(sent!.subject).toContain('اسٹور ایپ');
    expect(sent!.html).toContain('https://shop.example/ur/admin/accept-invite#token=tok_abc');
    expect(sent!.html).toContain('Ayesha &lt;Khan&gt;');
    expect(sent!.html).toContain('dir="rtl"');
    expect(logs.create).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'message-1', templateEvent: 'STAFF_INVITE' }),
    );
    expect(JSON.stringify(logs.recordAttempt.mock.calls)).not.toContain('tok_abc');
    expect(logs.recordSent).toHaveBeenCalledWith('message-1', 'mock', expect.any(String));
  });

  it('skips unknown templates, missing staff and deactivated staff without sending', async () => {
    await expect(
      processor.sendStaffEmail(job({ template: 'nope' as StaffEmailTemplate })),
    ).resolves.toEqual({ sent: false, reason: 'unknown_template' });

    findContact.mockResolvedValueOnce(null);
    await expect(processor.sendStaffEmail(job())).resolves.toEqual({
      sent: false,
      reason: 'no_recipient',
    });

    findContact.mockResolvedValueOnce({ ...contact, status: StaffUserStatus.DEACTIVATED });
    await expect(processor.sendStaffEmail(job())).resolves.toEqual({
      sent: false,
      reason: 'deactivated',
    });
    expect(provider.outbox()).toHaveLength(0);
  });
});
