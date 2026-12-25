import { formatMoney, type Locale } from '@storeapp/shared';
import { Button, Input, Select, Space, Table, Tag } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import layout from '../../.storybook/story-layout.module.scss';
import preview from '../../.storybook/preview';
import { ClayButton, ClayCard, ClayChip, ClayInput } from './clay';

/**
 * Nastaliq stress test (docs/10 §3): long Urdu text, Urdu mixed with Latin (SKUs, brand,
 * email) and numbers, in every control that has to fit tall glyphs. Look for clipped
 * descenders, overlapping lines and digits in the wrong place. Opens in Urdu; switch the
 * toolbar to English to compare.
 */
function NastaliqStress() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  // Data, not UI text: what real records put next to Urdu.
  const sku = 'SA-2026-00042';
  const email = 'orders@storeapp.example';
  const price = formatMoney(1_249_950, locale);
  const long = t('store.home.hero.description');
  const mixed = `${t('store.home.hero.title', { brand: 'Storeapp' })} ${sku}`;

  return (
    <Space orientation="vertical" size="large" className={layout.wide}>
      <Input value={mixed} readOnly aria-label={t('admin.login.email')} />
      <Input.TextArea value={long} autoSize readOnly aria-label={t('admin.login.email')} />
      <Select
        value="a"
        aria-label={t('admin.staff.columns.status')}
        options={[
          { value: 'a', label: `${t('store.home.features.payments.title')} · ${price}` },
          { value: 'b', label: t('store.home.features.tracking.description') },
        ]}
        className={layout.narrow}
      />
      <Table
        size="middle"
        pagination={false}
        rowKey="key"
        dataSource={[
          { key: 1, name: mixed, email, status: t('admin.staff.status.ACTIVE') },
          { key: 2, name: long, email, status: t('admin.staff.status.DEACTIVATED') },
        ]}
        columns={[
          { key: 'name', dataIndex: 'name', title: t('admin.staff.columns.name') },
          { key: 'email', dataIndex: 'email', title: t('admin.login.email') },
          {
            key: 'status',
            dataIndex: 'status',
            title: t('admin.staff.columns.status'),
            render: (status: string) => <Tag color="success">{status}</Tag>,
          },
        ]}
      />
      <div className={layout.row}>
        <Button type="primary">{t('store.home.contact.whatsapp')}</Button>
        <Button>{`${t('admin.staff.actions.resendInvite')} (3)`}</Button>
        <Tag>{sku}</Tag>
        <Tag color="processing">{price}</Tag>
      </div>
      <ClayCard tint="primary">
        <h3>{mixed}</h3>
        <p>{long}</p>
        <div className={layout.row}>
          <ClayButton>{t('store.home.contact.whatsapp')}</ClayButton>
          <ClayChip selected>{price}</ClayChip>
          <ClayChip>{t('store.home.features.languages.title')}</ClayChip>
        </div>
      </ClayCard>
      <ClayInput
        label={t('admin.login.email')}
        defaultValue={mixed}
        hint={t('validation.phone')}
        error={t('validation.email')}
      />
    </Space>
  );
}

const meta = preview.meta({
  title: 'Foundations/Nastaliq stress',
  component: NastaliqStress,
  globals: { locale: 'ur' },
});

export const Light = meta.story();

export const Dark = meta.story({ globals: { theme: 'dark' } });
