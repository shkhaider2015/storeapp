import { type AppConfig } from '../../../../core/config/app-config.service';
import { MessageRejectedError, type OutgoingMessage } from '../messaging-provider.interface';
import { TwilioMessagingProvider } from './twilio-messaging.provider';
import { isValidTwilioSignature, twilioSignature } from './twilio-signature';

const SID = `AC${'0'.repeat(32)}`;
const TOKEN = '12345';
const SETTINGS = {
  TWILIO_ACCOUNT_SID: SID,
  TWILIO_AUTH_TOKEN: TOKEN,
  TWILIO_SMS_FROM: 'STOREAPP',
  TWILIO_WHATSAPP_FROM: '+14155238886',
  WEB_BASE_URL: 'https://shop.example/',
};
const SMS: OutgoingMessage = {
  messageId: 'log-1',
  channel: 'SMS',
  to: '+923001234567',
  body: '123456 is your code',
  templateRef: null,
  templateVariables: ['123456'],
  validForSeconds: 300,
};

function setup(status = 201, answer: object = { sid: 'SM1' }, settings: object = {}) {
  const http = jest
    .fn()
    .mockImplementation(() => Promise.resolve(Response.json(answer, { status })));
  const values = { ...SETTINGS, ...settings } as Record<string, string>;
  const config = { get: (key: string) => values[key] } as unknown as AppConfig;
  const provider = new TwilioMessagingProvider(config, http as unknown as typeof fetch);
  const sent = () => {
    const [url, init] = http.mock.calls[0] as [string, RequestInit];
    return { url, init, form: Object.fromEntries(init.body as URLSearchParams) };
  };
  return { provider, http, sent };
}

describe('twilioSignature', () => {
  // The worked example of https://www.twilio.com/docs/usage/security
  const url = 'https://mycompany.com/myapp.php?foo=1&bar=2';
  const params = {
    CallSid: 'CA1234567890ABCDE',
    Caller: '+12349013030',
    Digits: '1234',
    From: '+12349013030',
    To: '+18005551212',
  };

  it('matches Twilio\u2019s published example', () => {
    expect(twilioSignature('12345', url, params)).toBe('0/KCTR6DLpKmkAf8muzZqo1nDgQ=');
  });

  it('refuses another token, URL, field or a truncated signature', () => {
    const good = twilioSignature('12345', url, params);
    expect(isValidTwilioSignature(good, '12345', url, params)).toBe(true);
    expect(isValidTwilioSignature(good, '54321', url, params)).toBe(false);
    expect(isValidTwilioSignature(good, '12345', `${url}&x=1`, params)).toBe(false);
    expect(isValidTwilioSignature(good, '12345', url, { ...params, Digits: '9' })).toBe(false);
    expect(isValidTwilioSignature(good.slice(1), '12345', url, params)).toBe(false);
  });
});

describe('TwilioMessagingProvider', () => {
  it('sends an SMS with a delivery callback that names our message', async () => {
    const { provider, sent } = setup();
    await expect(provider.send(SMS)).resolves.toEqual({ providerMessageId: 'SM1' });
    expect(sent().url).toBe(`https://api.twilio.com/2010-04-01/Accounts/${SID}/Messages.json`);
    expect(sent().init.headers).toEqual({
      Authorization: `Basic ${Buffer.from(`${SID}:${TOKEN}`).toString('base64')}`,
    });
    expect(sent().form).toEqual({
      From: 'STOREAPP',
      To: '+923001234567',
      Body: '123456 is your code',
      ValidityPeriod: '300',
      StatusCallback: 'https://shop.example/api/v1/webhooks/twilio/status?messageId=log-1',
    });
  });

  it('sends the approved WhatsApp template, never free text', async () => {
    const { provider, sent } = setup();
    await provider.send({ ...SMS, channel: 'WHATSAPP', templateRef: 'HX1' });
    expect(sent().form).toMatchObject({
      From: 'whatsapp:+14155238886',
      To: 'whatsapp:+923001234567',
      ContentSid: 'HX1',
      ContentVariables: '{"1":"123456"}',
    });
    expect(sent().form.Body).toBeUndefined();
  });

  it('refuses WhatsApp without a template id before calling Twilio', async () => {
    const { provider, http } = setup();
    await expect(provider.send({ ...SMS, channel: 'WHATSAPP' })).rejects.toMatchObject({
      code: 'NO_TEMPLATE_REF',
    });
    expect(http).not.toHaveBeenCalled();
  });

  it('tells wrong numbers, other refusals and outages apart', async () => {
    const refused = (status: number, code: number) => setup(status, { code }).provider.send(SMS);
    await expect(refused(400, 21211)).rejects.toMatchObject({
      code: '21211',
      invalidRecipient: true,
    });
    await expect(refused(400, 21610)).rejects.toMatchObject({
      code: '21610',
      invalidRecipient: false,
    });
    await expect(refused(429, 20429)).rejects.not.toBeInstanceOf(MessageRejectedError);
    await expect(refused(503, 20503)).rejects.not.toBeInstanceOf(MessageRejectedError);
  });

  it('knows what is set up', () => {
    expect(setup().provider.capabilities).toEqual({
      sms: true,
      whatsapp: true,
      deliveryReports: true,
    });
    const local = setup(201, {}, { WEB_BASE_URL: 'http://localhost:3000' });
    expect(local.provider.capabilities.deliveryReports).toBe(false);
    const none = setup(201, {}, { TWILIO_AUTH_TOKEN: undefined });
    expect(none.provider.capabilities).toEqual({
      sms: false,
      whatsapp: false,
      deliveryReports: false,
    });
  });

  describe('status callback', () => {
    const url = 'https://shop.example/api/v1/webhooks/twilio/status?messageId=log-1';
    const body = { MessageSid: 'SM1', MessageStatus: 'undelivered', ErrorCode: '30003' };
    const callback = (fields: Record<string, unknown>, signature?: string) => ({
      query: 'messageId=log-1',
      headers: { 'x-twilio-signature': signature ?? twilioSignature(TOKEN, url, fields) },
      body: fields,
    });

    it('reads a signed report', () => {
      expect(setup().provider.parseStatusCallback(callback(body))).toEqual({
        eventId: 'SM1:undelivered',
        messageId: 'log-1',
        providerMessageId: 'SM1',
        status: 'UNDELIVERED',
        errorCode: '30003',
      });
    });

    it('ignores steps on the way', () => {
      const report = setup().provider.parseStatusCallback(
        callback({ MessageSid: 'SM1', MessageStatus: 'sending' }),
      );
      expect(report).toMatchObject({ status: null, errorCode: null });
    });

    it('refuses an unsigned, forged or altered report', () => {
      const { provider } = setup();
      expect(provider.parseStatusCallback({ ...callback(body), headers: {} })).toBeNull();
      expect(provider.parseStatusCallback(callback(body, 'forged'))).toBeNull();
      expect(
        provider.parseStatusCallback({ ...callback(body), query: 'messageId=log-2' }),
      ).toBeNull();
    });
  });
});
