import { PlusOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import { useTranslations } from 'next-intl';
import preview from '../../../.storybook/preview';
import { PageHeader } from './page-header';

const meta = preview.meta({
  title: 'Admin/PageHeader',
  component: PageHeader,
  tags: ['autodocs'],
  parameters: { surface: 'admin' },
  args: { title: null },
  argTypes: {
    title: { control: false },
    description: { control: false },
    actions: { control: false },
  },
  render: function Render() {
    const t = useTranslations('admin.staff');
    return <PageHeader title={t('title')} />;
  },
});

export const TitleOnly = meta.story();

export const WithDescriptionAndActions = meta.story({
  render: function Render() {
    const t = useTranslations('admin.staff');
    return (
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={
          <Button type="primary" icon={<PlusOutlined />}>
            {t('actions.invite')}
          </Button>
        }
      />
    );
  },
});
