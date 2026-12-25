import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import preview from '../../../.storybook/preview';
import { FormikForm } from './formik-form';
import { MoneyField, NumberField } from './number-fields';

function Example({ invalid, disabled }: { invalid: boolean; disabled: boolean }) {
  const t = useTranslations('admin.products.variants');
  const tv = useTranslations('validation');
  const formik = useFormik({
    initialValues: { price: '1250.50', weight: 450 as number | null },
    initialErrors: invalid ? { price: tv('aboveZero'), weight: tv('wholeNumber') } : {},
    initialTouched: { price: true, weight: true },
    onSubmit: () => undefined,
  });
  return (
    <FormikForm formik={formik} disabled={disabled}>
      <MoneyField formik={formik} name="price" label={t('price')} required />
      <NumberField formik={formik} name="weight" label={t('weight')} unit="g" />
    </FormikForm>
  );
}

/** Rupees and numbers in a Formik form. */
const meta = preview.meta({
  title: 'Admin/NumberFields',
  component: Example,
  tags: ['autodocs'],
  parameters: { surface: 'admin' },
  args: { invalid: false, disabled: false },
});

export const Filled = meta.story();

export const Invalid = meta.story({ args: { invalid: true } });

export const ReadOnly = meta.story({ args: { disabled: true } });
