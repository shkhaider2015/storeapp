import { Button, Input } from 'antd';
import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import preview from '../../../.storybook/preview';
import { loginSchema } from '@/forms/auth';
import { FormField, FormikForm } from './formik-form';

/**
 * Formik owns values and validation (a Yup schema from `forms/`); Ant Design lays out
 * labels and errors. Submit the empty form to see the translated errors.
 */
function LoginExample({ initialEmail }: { initialEmail: string }) {
  const t = useTranslations('admin.login');
  const tv = useTranslations('validation');
  const formik = useFormik({
    initialValues: { email: initialEmail, password: '' },
    validationSchema: loginSchema(tv),
    onSubmit: () => undefined,
  });
  return (
    <FormikForm formik={formik}>
      <FormField formik={formik} name="email" label={t('email')} required>
        {(control) => (
          <Input
            {...control}
            type="email"
            autoComplete="email"
            {...formik.getFieldProps('email')}
          />
        )}
      </FormField>
      <FormField formik={formik} name="password" label={t('password')} required>
        {(control) => (
          <Input.Password
            {...control}
            autoComplete="current-password"
            {...formik.getFieldProps('password')}
          />
        )}
      </FormField>
      <Button type="primary" htmlType="submit">
        {t('submit')}
      </Button>
    </FormikForm>
  );
}

const meta = preview.meta({
  title: 'Admin/FormikForm',
  component: LoginExample,
  tags: ['autodocs'],
  parameters: { surface: 'admin' },
  args: { initialEmail: '' },
});

export const Empty = meta.story();

export const InvalidEmail = meta.story({ args: { initialEmail: 'name@' } });
