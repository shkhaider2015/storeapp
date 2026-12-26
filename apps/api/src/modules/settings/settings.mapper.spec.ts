import { DEFAULT_STORE_SETTINGS } from '../../database/seeds/store-settings.seed';
import { toPublicSettings } from './settings.mapper';
import { StoreSettings } from './store-settings.entity';

describe('toPublicSettings', () => {
  const settings = Object.assign(new StoreSettings(), DEFAULT_STORE_SETTINGS, {
    version: 3,
    updatedBy: '018f0000-0000-7000-8000-000000000001',
    updatedAt: new Date('2026-12-19T00:00:00Z'),
  });
  const json = JSON.stringify(toPublicSettings(settings));

  it('includes what the storefront renders', () => {
    expect(toPublicSettings(settings)).toMatchObject({
      brandName: { en: 'Storeapp', ur: 'اسٹور ایپ' },
      currencyCode: 'PKR',
      checkout: { defaultShippingFee: 25_000, codEnabled: true, returnWindowDays: 7 },
      version: 3,
    });
  });

  it('leaves out staff-only operational values', () => {
    for (const key of [
      'orderNumberPrefix',
      'stageSlaMinutes',
      'lowStockDefault',
      'codAutoCancelHours',
      'codReviewOrderValue',
      'onlinePaymentWindowMinutes',
      'checkoutReservationMinutes',
      'updatedBy',
    ]) {
      expect(json).not.toContain(`"${key}"`);
    }
  });
});
