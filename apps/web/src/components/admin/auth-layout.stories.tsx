import { Button, Flex, Input, Typography } from 'antd';
import { useTranslations } from 'next-intl';
import preview from '../../../.storybook/preview';
import { AuthLayout } from './auth-layout';

/** Frame for the signed-out admin pages: brand, language and theme switches, one card. */
const meta = preview.meta({
  title: 'Admin/AuthLayout',
  component: AuthLayout,
  tags: ['autodocs'],
  parameters: { surface: 'admin', layout: 'fullscreen' },
  args: { children: null },
  argTypes: { children: { control: false } },
  render: function Render() {
    const t = useTranslations('admin.login');
    return (
      <AuthLayout>
        <Flex vertical gap="middle">
          <Typography.Title level={4}>{t('title')}</Typography.Title>
          <Input aria-label={t('email')} type="email" />
          <Button type="primary" block>
            {t('submit')}
          </Button>
        </Flex>
      </AuthLayout>
    );
  },
});

export const Default = meta.story();
