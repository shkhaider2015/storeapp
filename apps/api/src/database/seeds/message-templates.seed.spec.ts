import {
  hasTemplateProblems,
  LOCALES,
  MESSAGE_EVENTS,
  MessageChannel,
  MessageEvent,
  fillTemplate,
  smsSize,
  templateProblems,
} from '@storeapp/shared';
import { DEFAULT_CITIES } from './cities.seed';
import { DEFAULT_MESSAGE_TEMPLATES } from './message-templates.seed';

describe('default message templates', () => {
  it('cover every channel of every event', () => {
    const expected = Object.entries(MESSAGE_EVENTS).flatMap(([event, { channels }]) =>
      channels.map((channel) => `${event}:${channel}`),
    );
    expect(DEFAULT_MESSAGE_TEMPLATES.map((t) => `${t.event}:${t.channel}`).sort()).toEqual(
      expected.sort(),
    );
  });

  it.each(
    DEFAULT_MESSAGE_TEMPLATES.flatMap((t) =>
      LOCALES.map((locale) => [t.event, t.channel, locale, t.texts[locale]] as const),
    ),
  )('%s %s %s passes the editor checks', (event: MessageEvent, _channel, _locale, text) => {
    const all = `${text.subject ?? ''}\n${text.body}`;
    expect(hasTemplateProblems(templateProblems(event, all))).toBe(false);
  });

  it('keep codes to one English and two Urdu segments', () => {
    const { texts } = DEFAULT_MESSAGE_TEMPLATES.find((t) => t.channel === MessageChannel.SMS)!;
    const values = { code: '123456', minutes: '5', brand: 'Storeapp' };
    expect(smsSize(fillTemplate(texts.en.body, values)).segments).toBe(1);
    expect(
      smsSize(fillTemplate(texts.ur.body, { ...values, brand: 'اسٹور ایپ' })).segments,
    ).toBeLessThanOrEqual(2);
  });
});

describe('default order messages', () => {
  it.each([
    MessageEvent.ORDER_CONFIRMATION,
    MessageEvent.ORDER_CANCELLED,
    MessageEvent.ORDER_UPDATED,
    MessageEvent.ORDER_TRACKING_LINK,
  ])('%s fits into two English and three Urdu SMS parts', (event) => {
    const { texts } = DEFAULT_MESSAGE_TEMPLATES.find(
      (t) => t.event === event && t.channel === MessageChannel.SMS,
    )!;
    const link = `https://www.my-store.pk/ur/track/${'x'.repeat(43)}`;
    const values = { orderNumber: 'ORD-2026-000123', link };
    const en = fillTemplate(texts.en.body, { ...values, brand: 'Storeapp', total: 'Rs 125,500' });
    const ur = fillTemplate(texts.ur.body, {
      ...values,
      brand: 'اسٹور ایپ',
      total: '125,500 روپے',
    });
    expect(smsSize(en).segments).toBeLessThanOrEqual(2);
    expect(smsSize(ur).segments).toBeLessThanOrEqual(3);
  });
});

describe('default cities', () => {
  it('have no duplicates within a province', () => {
    for (const cities of Object.values(DEFAULT_CITIES)) {
      expect(new Set(cities.map(([name]) => name)).size).toBe(cities.length);
      expect(new Set(cities.map(([, name]) => name)).size).toBe(cities.length);
    }
  });
});
