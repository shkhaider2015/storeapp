'use client';

import { PrinterOutlined } from '@ant-design/icons';
import { type Locale, LOCALES, OrderDocument } from '@storeapp/shared';
import { App, Button, Select, Space } from 'antd';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useErrorText } from '@/components/common/use-error-text';
import { type Paper, usePaperMutation } from '@/features/shipments/shipments-api';

/** Long enough for the new tab to read the file. */
const KEEP_MS = 60_000;

/** Opens a paper in a new tab, to print from there. */
function PaperButton({ paper, name }: { paper: Paper; name: 'label' | OrderDocument }) {
  const t = useTranslations('admin.fulfillment.print');
  const { message } = App.useApp();
  const errorText = useErrorText();
  const [load, { isLoading }] = usePaperMutation();
  const open = async () => {
    // Now, while it counts as the answer to a click: the file may take seconds.
    const tab = window.open('', '_blank');
    if (!tab) {
      void message.error(t('blocked'));
      return;
    }
    try {
      const url = await load(paper).unwrap();
      tab.location.replace(url);
      setTimeout(() => URL.revokeObjectURL(url), KEEP_MS);
    } catch (err) {
      tab.close();
      void message.error(errorText(err));
    }
  };
  return (
    <Button icon={<PrinterOutlined aria-hidden />} loading={isLoading} onClick={() => void open()}>
      {t(name)}
    </Button>
  );
}

/** The courier's label. */
export function LabelButton({ shipmentId }: { shipmentId: string }) {
  return <PaperButton paper={{ shipmentId }} name="label" />;
}

/** Invoice and packing slip, in the language of the customer unless another is chosen. */
export function DocumentButtons({ orderId, locale }: { orderId: string; locale: Locale }) {
  const t = useTranslations('admin.fulfillment.print');
  const tLocale = useTranslations('common.locale.name');
  const [language, setLanguage] = useState(locale);
  return (
    <Space wrap>
      {Object.values(OrderDocument).map((document) => (
        <PaperButton
          key={document}
          name={document}
          paper={{ orderId, document, locale: language }}
        />
      ))}
      <Select<Locale>
        aria-label={t('language')}
        value={language}
        onChange={setLanguage}
        options={LOCALES.map((value) => ({ value, label: tLocale(value) }))}
      />
    </Space>
  );
}
