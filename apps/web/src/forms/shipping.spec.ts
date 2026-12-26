import { ShippingLimits } from '@storeapp/shared';
import { citySchema, zoneSchema } from './shipping';
import { testT } from './test-translator';

const zone = {
  name: 'Karachi',
  fee: '150',
  freeShippingThreshold: '',
  isActive: true,
  cityIds: [],
};
const city = {
  nameEn: 'Lahore',
  nameUr: 'لاہور',
  province: 'PUNJAB',
  shippingZoneId: null,
  isActive: true,
  aliases: ['LHE'],
};

it('accepts a zone that is free, or has its own threshold', () => {
  const schema = zoneSchema(testT);
  expect(schema.isValidSync(zone)).toBe(true);
  expect(schema.isValidSync({ ...zone, fee: '0', freeShippingThreshold: '5000' })).toBe(true);
});

it('refuses a zone without a name or fee, or with a fee the API refuses', () => {
  const schema = zoneSchema(testT);
  expect(() => schema.validateSync({ ...zone, name: ' ' })).toThrow('required');
  expect(() => schema.validateSync({ ...zone, fee: '' })).toThrow('required');
  const tooMuch = String(ShippingLimits.FEE_MAX / 100 + 1);
  expect(() => schema.validateSync({ ...zone, fee: tooMuch })).toThrow('outOfRange');
});

it('needs both names and the province of a city', () => {
  const schema = citySchema(testT);
  expect(schema.isValidSync(city)).toBe(true);
  expect(() => schema.validateSync({ ...city, nameUr: '' })).toThrow('required');
  expect(() => schema.validateSync({ ...city, province: '' })).toThrow('required');
});
