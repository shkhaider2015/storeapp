import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import preview from '../../../.storybook/preview';
import en from '@/i18n/messages/en.json';
import ur from '@/i18n/messages/ur.json';
import { BilingualField } from './bilingual-field';
import { FormikForm } from './formik-form';

/** English and Urdu side by side; the Urdu input is right-to-left in Nastaliq on any page. */
function Example({
  textEn,
  textUr,
  multiline,
}: {
  textEn: string;
  textUr: string;
  multiline: boolean;
}) {
  const t = useTranslations('admin.categories.form');
  const formik = useFormik({
    initialValues: { textEn, textUr },
    onSubmit: () => undefined,
  });
  return (
    <FormikForm formik={formik}>
      <BilingualField
        formik={formik}
        name="text"
        label={multiline ? t('text') : t('name')}
        required
        multiline={multiline}
      />
    </FormikForm>
  );
}

const meta = preview.meta({
  title: 'Admin/BilingualField',
  component: Example,
  tags: ['autodocs'],
  parameters: { surface: 'admin' },
  args: {
    textEn: en.admin.categories.title,
    textUr: ur.admin.categories.title,
    multiline: false,
  },
});

export const Filled = meta.story();

export const UrduMissing = meta.story({ args: { textUr: '' } });

export const LongText = meta.story({
  args: {
    textEn: en.store.home.hero.description,
    textUr: ur.store.home.hero.description,
    multiline: true,
  },
});
