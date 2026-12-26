import { ErrorCode } from '@storeapp/shared';
import { useTranslations } from 'next-intl';
import preview from '../../../.storybook/preview';
import { CodeForm } from './code-form';

const meta = preview.meta({
  title: 'Store/CodeForm',
  component: CodeForm,
  tags: ['autodocs'],
  args: {
    phone: '0300 1234567',
    withPassword: false,
    submitLabel: null,
    onSubmit: () =>
      Promise.reject({ status: 400, code: ErrorCode.OTP_INVALID, details: [] } as unknown as Error),
    onResend: () => Promise.resolve(),
    onChangePhone: () => undefined,
  },
  argTypes: { submitLabel: { control: false } },
  render: function Render(args) {
    const t = useTranslations('store.auth');
    return (
      <CodeForm {...args} submitLabel={args.withPassword ? t('reset.submit') : t('login.submit')} />
    );
  },
});

/** Any code is refused here, to show the error. */
export const SignIn = meta.story();

export const PasswordReset = meta.story({ args: { withPassword: true } });
