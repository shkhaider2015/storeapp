import fullMetadata from 'libphonenumber-js/metadata.mobile.json';
import { toPkMobile } from './index';
import { PK_MOBILE_METADATA } from './pk-mobile.metadata';

describe('toPkMobile', () => {
  it.each([
    '03001234567',
    '0300 1234567',
    '0300-1234567',
    '+92 300 1234567',
    '+923001234567',
    '0092 300 1234567',
    '923001234567',
    '3001234567',
    '۰۳۰۰۱۲۳۴۵۶۷',
  ])('reads %s', (input) => expect(toPkMobile(input)).toBe('+923001234567'));

  it.each(['', 'abc', '0300123456', '030012345678', '02134567890', '+14155552671', '+92'])(
    'refuses %s',
    (input) => expect(toPkMobile(input)).toBeNull(),
  );

  it('uses the metadata of the installed library', () => {
    expect(PK_MOBILE_METADATA.countries.PK).toEqual(fullMetadata.countries.PK);
    expect(PK_MOBILE_METADATA).toHaveProperty('version', fullMetadata.version);
  });
});
