import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import layout from '../../../.storybook/story-layout.module.scss';
import preview from '../../../.storybook/preview';
import { FormField, FormikForm } from './formik-form';
import { type ProductName, ProductSelect } from './product-select';

const PRODUCTS: readonly ProductName[] = [
  { id: 'shawl', nameEn: 'Pashmina shawl', nameUr: 'پشمینہ شال' },
  { id: 'brooch', nameEn: 'Sample brooch', nameUr: null },
];

function Example({ chosen, invalid }: { chosen: readonly ProductName[]; invalid: boolean }) {
  const t = useTranslations('admin.coupons.form');
  const tv = useTranslations('validation');
  const formik = useFormik({
    initialValues: { productIds: chosen.map((product) => product.id) },
    initialErrors: invalid ? { productIds: tv('required') } : {},
    initialTouched: { productIds: true } as object,
    onSubmit: () => undefined,
  });
  return (
    <div className={layout.narrow}>
      <FormikForm formik={formik}>
        <FormField formik={formik} name="productIds" label={t('products')} required>
          {(control) => (
            <ProductSelect
              control={control}
              value={formik.values.productIds}
              initial={chosen}
              onChange={(ids) => void formik.setFieldValue('productIds', ids)}
            />
          )}
        </FormField>
      </FormikForm>
    </div>
  );
}

/** Products found by searching. There is no API here, so only the chosen ones are listed. */
const meta = preview.meta({
  title: 'Admin/ProductSelect',
  component: Example,
  tags: ['autodocs'],
  parameters: { surface: 'admin' },
  args: { chosen: PRODUCTS, invalid: false },
  argTypes: { chosen: { control: false } },
});

export const Chosen = meta.story();

export const Invalid = meta.story({ args: { chosen: [], invalid: true } });
