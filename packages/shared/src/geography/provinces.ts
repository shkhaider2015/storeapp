/** Provinces and territories of Pakistan (`cities.province`). */
export const Province = {
  PUNJAB: 'PUNJAB',
  SINDH: 'SINDH',
  KHYBER_PAKHTUNKHWA: 'KHYBER_PAKHTUNKHWA',
  BALOCHISTAN: 'BALOCHISTAN',
  ISLAMABAD: 'ISLAMABAD',
  AZAD_KASHMIR: 'AZAD_KASHMIR',
  GILGIT_BALTISTAN: 'GILGIT_BALTISTAN',
} as const;
export type Province = (typeof Province)[keyof typeof Province];
