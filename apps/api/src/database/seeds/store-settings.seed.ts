import { DEFAULT_THEME, OrderStatus } from '@storeapp/shared';
import type { DataSource } from 'typeorm';
import { STORE_SETTINGS_ID, StoreSettings } from '../../modules/settings/store-settings.entity';

/**
 * Default store settings (docs/02-data-model.md §2). Rebranding a deployment means
 * editing these in the admin panel (or this seed before first run), never code.
 */
export const DEFAULT_STORE_SETTINGS: Omit<StoreSettings, 'version' | 'updatedAt' | 'updatedBy'> = {
  id: STORE_SETTINGS_ID,
  brandNameEn: 'Storeapp',
  brandNameUr: 'اسٹور ایپ',
  logoImageId: null,
  logoDarkImageId: null,
  faviconImageId: null,
  currencyCode: 'PKR',
  currencyMinorUnits: 2,
  defaultLocale: 'en',
  contactEmail: null,
  contactPhoneE164: null,
  whatsappE164: null,
  addressEn: null,
  addressUr: null,
  theme: DEFAULT_THEME,
  socialLinks: {},
  defaultShippingFee: 25_000, // Rs 250
  freeShippingThreshold: null,
  codEnabled: true,
  codFee: 0,
  codMaxOrderValue: null,
  codAutoCancelHours: 72,
  // Rs 15,000
  codReviewOrderValue: 1_500_000,
  returnWindowDays: 7,
  maxDeliveryAttempts: 3,
  lowStockDefault: 5,
  stageSlaMinutes: { [OrderStatus.PENDING_CONFIRMATION]: 240, [OrderStatus.CONFIRMED]: 480 },
  orderNumberPrefix: 'ORD',
  onlinePaymentWindowMinutes: 30,
  checkoutReservationMinutes: 15,
  ga4MeasurementId: null,
  metaPixelId: null,
};

/** Inserts the settings row if it is missing; never overwrites edited settings. */
export async function seedStoreSettings(dataSource: DataSource): Promise<boolean> {
  const result = await dataSource
    .createQueryBuilder()
    .insert()
    .into(StoreSettings)
    .values(DEFAULT_STORE_SETTINGS)
    .orIgnore()
    .execute();
  // RETURNING yields a row only when the insert happened.
  return (result.raw as unknown[]).length > 0;
}
