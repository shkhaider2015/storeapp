import { Province } from '@storeapp/shared';
import type { DataSource } from 'typeorm';
import { City } from '../../modules/geography/entities/city.entity';

type Row = [nameEn: string, nameUr: string, aliases?: string[]];

/**
 * The larger cities of Pakistan. Phase 10 adds shipping zones and an admin screen for the
 * rest; aliases are other spellings, for matching courier lists and imports.
 */
export const DEFAULT_CITIES: Record<Province, Row[]> = {
  [Province.PUNJAB]: [
    ['Lahore', 'لاہور', ['LHR']],
    ['Faisalabad', 'فیصل آباد', ['Lyallpur']],
    ['Rawalpindi', 'راولپنڈی', ['Pindi', 'RWP']],
    ['Gujranwala', 'گوجرانوالہ'],
    ['Multan', 'ملتان'],
    ['Bahawalpur', 'بہاولپور'],
    ['Sargodha', 'سرگودھا'],
    ['Sialkot', 'سیالکوٹ'],
    ['Sheikhupura', 'شیخوپورہ'],
    ['Rahim Yar Khan', 'رحیم یار خان', ['RYK']],
    ['Jhang', 'جھنگ'],
    ['Dera Ghazi Khan', 'ڈیرہ غازی خان', ['DG Khan', 'D.G. Khan']],
    ['Gujrat', 'گجرات'],
    ['Sahiwal', 'ساہیوال'],
    ['Wah Cantt', 'واہ کینٹ', ['Wah', 'Wah Cantonment']],
    ['Kasur', 'قصور'],
    ['Okara', 'اوکاڑہ'],
    ['Chiniot', 'چنیوٹ'],
    ['Hafizabad', 'حافظ آباد'],
    ['Mandi Bahauddin', 'منڈی بہاءالدین', ['MB Din']],
    ['Jhelum', 'جہلم'],
    ['Khanewal', 'خانیوال'],
    ['Muzaffargarh', 'مظفرگڑھ'],
    ['Bahawalnagar', 'بہاولنگر'],
    ['Vehari', 'وہاڑی'],
    ['Pakpattan', 'پاکپتن'],
    ['Khushab', 'خوشاب'],
    ['Mianwali', 'میانوالی'],
    ['Chakwal', 'چکوال'],
    ['Attock', 'اٹک'],
    ['Toba Tek Singh', 'ٹوبہ ٹیک سنگھ', ['TT Singh']],
    ['Layyah', 'لیہ'],
    ['Lodhran', 'لودھراں'],
    ['Narowal', 'نارووال'],
    ['Bhakkar', 'بھکر'],
    ['Nankana Sahib', 'ننکانہ صاحب'],
    ['Taxila', 'ٹیکسلا'],
    ['Murree', 'مری'],
  ],
  [Province.SINDH]: [
    ['Karachi', 'کراچی', ['KHI']],
    ['Hyderabad', 'حیدرآباد'],
    ['Sukkur', 'سکھر'],
    ['Larkana', 'لاڑکانہ'],
    ['Nawabshah', 'نواب شاہ', ['Shaheed Benazirabad']],
    ['Mirpur Khas', 'میرپور خاص', ['Mirpurkhas']],
    ['Jacobabad', 'جیکب آباد'],
    ['Shikarpur', 'شکارپور'],
    ['Khairpur', 'خیرپور'],
    ['Dadu', 'دادو'],
    ['Tando Adam', 'ٹنڈو آدم'],
    ['Thatta', 'ٹھٹھہ'],
    ['Badin', 'بدین'],
  ],
  [Province.KHYBER_PAKHTUNKHWA]: [
    ['Peshawar', 'پشاور', ['PEW']],
    ['Mardan', 'مردان'],
    ['Abbottabad', 'ایبٹ آباد'],
    ['Swat', 'سوات', ['Mingora', 'Saidu Sharif']],
    ['Kohat', 'کوہاٹ'],
    ['Dera Ismail Khan', 'ڈیرہ اسماعیل خان', ['DI Khan', 'D.I. Khan']],
    ['Bannu', 'بنوں'],
    ['Nowshera', 'نوشہرہ'],
    ['Charsadda', 'چارسدہ'],
    ['Swabi', 'صوابی'],
    ['Mansehra', 'مانسہرہ'],
    ['Haripur', 'ہری پور'],
  ],
  [Province.BALOCHISTAN]: [
    ['Quetta', 'کوئٹہ', ['UET']],
    ['Turbat', 'تربت'],
    ['Khuzdar', 'خضدار'],
    ['Hub', 'حب', ['Hub Chowki']],
    ['Chaman', 'چمن'],
    ['Gwadar', 'گوادر'],
    ['Sibi', 'سبی'],
  ],
  [Province.ISLAMABAD]: [['Islamabad', 'اسلام آباد', ['ISB']]],
  [Province.AZAD_KASHMIR]: [
    ['Muzaffarabad', 'مظفرآباد'],
    ['Mirpur', 'میرپور', ['Mirpur AJK']],
    ['Kotli', 'کوٹلی'],
    ['Bhimber', 'بھمبر'],
    ['Rawalakot', 'راولاکوٹ'],
  ],
  [Province.GILGIT_BALTISTAN]: [
    ['Gilgit', 'گلگت'],
    ['Skardu', 'سکردو'],
  ],
};

/** Adds cities that are missing; never changes edited ones. Returns how many it added. */
export async function seedCities(dataSource: DataSource): Promise<number> {
  const rows = Object.entries(DEFAULT_CITIES).flatMap(([province, cities]) =>
    cities.map(([nameEn, nameUr, aliases = []]) => {
      const city = dataSource.manager.create(City, {
        nameEn,
        nameUr,
        province: province as Province,
        aliases,
      });
      city.assignId();
      return city;
    }),
  );
  const result = await dataSource
    .createQueryBuilder()
    .insert()
    .into(City)
    .values(rows)
    .orIgnore()
    .execute();
  return (result.raw as unknown[]).length;
}
