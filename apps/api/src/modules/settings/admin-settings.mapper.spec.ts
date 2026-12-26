import { Permission } from '@storeapp/shared';
import { DEFAULT_STORE_SETTINGS } from '../../database/seeds/store-settings.seed';
import { toAdminSettings } from './admin-settings.mapper';
import { StoreSettings } from './store-settings.entity';

describe('toAdminSettings', () => {
  const settings = Object.assign(new StoreSettings(), DEFAULT_STORE_SETTINGS, {
    version: 7,
    updatedAt: new Date('2026-12-25T00:00:00Z'),
  });

  it('shows COD staff only COD and shared fields', () => {
    const dto = toAdminSettings(settings, [Permission.COD_RULES]);
    expect(dto).toMatchObject({ version: 7, canEditStore: false, codFee: settings.codFee });
    expect(dto.operationalFields).toEqual([
      'codEnabled',
      'codFee',
      'codMaxOrderValue',
      'codAutoCancelHours',
      'codReviewOrderValue',
      'returnWindowDays',
      'lowStockDefault',
      'stageSlaMinutes',
    ]);
    expect(dto).not.toHaveProperty('defaultShippingFee');
    expect(dto).not.toHaveProperty('brandNameEn');
    expect(dto).not.toHaveProperty('currencyCode');
  });

  it('shows store fields and read-only currency only with settings.store', () => {
    const dto = toAdminSettings(settings, [Permission.SETTINGS_STORE]);
    expect(dto).toMatchObject({
      canEditStore: true,
      operationalFields: [],
      brandNameEn: settings.brandNameEn,
      ga4MeasurementId: settings.ga4MeasurementId,
      currencyCode: 'PKR',
    });
    expect(dto).not.toHaveProperty('codFee');
  });

  it('shows nothing editable to staff without a settings permission', () => {
    const dto = toAdminSettings(settings, [Permission.ORDERS_VIEW]);
    expect(Object.keys(dto).sort()).toEqual([
      'canEditStore',
      'operationalFields',
      'updatedAt',
      'version',
    ]);
  });
});
