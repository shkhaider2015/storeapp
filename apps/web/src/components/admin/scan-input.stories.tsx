import { useTranslations } from 'next-intl';
import preview from '../../../.storybook/preview';
import { ScanInput } from './scan-input';

const KNOWN = 'SHIRT-M';

function Example({ disabled }: { disabled?: boolean }) {
  const t = useTranslations('admin.fulfillment.scan');
  return (
    <ScanInput
      label={t('label')}
      disabled={disabled}
      onScan={(code) =>
        code.toUpperCase() === KNOWN
          ? { type: 'success', text: t('ticked', { sku: KNOWN, checked: '1', expected: '2' }) }
          : { type: 'danger', text: t('unknown', { code }) }
      }
    />
  );
}

/** Type `SHIRT-M` and press Enter, as a scanner does; anything else is not in the order. */
const meta = preview.meta({
  title: 'Admin/ScanInput',
  component: Example,
  tags: ['autodocs'],
  parameters: { surface: 'admin' },
});

export const Ready = meta.story();

export const Disabled = meta.story({ args: { disabled: true } });
