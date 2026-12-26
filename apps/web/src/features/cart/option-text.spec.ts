import { optionTexts } from './option-text';

const options = [
  { nameEn: 'Size', nameUr: 'سائز', labelEn: 'M', labelUr: null, unit: null },
  { nameEn: 'Volume', nameUr: 'مقدار', labelEn: '100', labelUr: '100', unit: 'ml' },
];

it('shows options in the page’s language, with units, and English while the Urdu is missing', () => {
  expect(optionTexts(options, 'en')).toEqual([
    { name: 'Size', value: 'M' },
    { name: 'Volume', value: '100 ml' },
  ]);
  expect(optionTexts(options, 'ur')).toEqual([
    { name: 'سائز', value: 'M' },
    { name: 'مقدار', value: '100 ml' },
  ]);
});
