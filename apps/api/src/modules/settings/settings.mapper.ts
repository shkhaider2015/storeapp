import { type PublicSettingsDto } from './settings.dto';
import { type StoreSettings } from './store-settings.entity';

export function toPublicSettings(s: StoreSettings): PublicSettingsDto {
  return {
    brandName: { en: s.brandNameEn, ur: s.brandNameUr },
    logoImageId: s.logoImageId,
    logoDarkImageId: s.logoDarkImageId,
    faviconImageId: s.faviconImageId,
    currencyCode: s.currencyCode,
    currencyMinorUnits: s.currencyMinorUnits,
    defaultLocale: s.defaultLocale,
    contact: {
      email: s.contactEmail,
      phoneE164: s.contactPhoneE164,
      whatsappE164: s.whatsappE164,
    },
    address: { en: s.addressEn, ur: s.addressUr },
    theme: s.theme,
    socialLinks: s.socialLinks,
    checkout: {
      defaultShippingFee: s.defaultShippingFee,
      freeShippingThreshold: s.freeShippingThreshold,
      codEnabled: s.codEnabled,
      codFee: s.codFee,
      codMaxOrderValue: s.codMaxOrderValue,
      returnWindowDays: s.returnWindowDays,
    },
    analytics: { ga4MeasurementId: s.ga4MeasurementId, metaPixelId: s.metaPixelId },
    version: s.version,
  };
}
