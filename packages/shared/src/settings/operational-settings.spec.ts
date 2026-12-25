import { Permission } from '../permissions/permissions';
import { editableOperationalSettings, OPERATIONAL_SETTING_FIELDS } from './operational-settings';

describe('editableOperationalSettings', () => {
  it('gives shipping managers the shipping and shared fields only', () => {
    expect(editableOperationalSettings([Permission.SHIPPING_MANAGE]).sort()).toEqual(
      [
        'defaultShippingFee',
        'freeShippingThreshold',
        'lowStockDefault',
        'maxDeliveryAttempts',
        'returnWindowDays',
        'stageSlaMinutes',
      ].sort(),
    );
  });

  it('gives COD rule editors the COD and shared fields only', () => {
    const fields = editableOperationalSettings([Permission.COD_RULES]);
    expect(fields).toContain('codFee');
    expect(fields).not.toContain('defaultShippingFee');
  });

  it('gives everything to holders of both, and nothing to others', () => {
    expect(editableOperationalSettings([Permission.SHIPPING_MANAGE, Permission.COD_RULES])).toEqual(
      OPERATIONAL_SETTING_FIELDS,
    );
    expect(editableOperationalSettings([Permission.FULFILLMENT_PICK])).toEqual([]);
  });
});
