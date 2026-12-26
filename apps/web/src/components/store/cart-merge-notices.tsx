'use client';

import { type Locale } from '@storeapp/shared';
import { useLocale, useTranslations } from 'next-intl';
import { type CartMergeNoticeItem } from '@/features/cart/cart-api';
import { optionTexts } from '@/features/cart/option-text';
import { localName } from '@/features/catalog/localized';
import { Notice } from './notice';
import formStyles from './store-form.module.scss';

/** After signing in: items of the guest cart that did not fit into the account's cart. */
export function CartMergeNotices({
  notices,
  onDismiss,
}: {
  notices: readonly CartMergeNoticeItem[];
  onDismiss: () => void;
}) {
  const t = useTranslations('store.cart.merge');
  const locale = useLocale() as Locale;
  if (!notices.length) return null;
  return (
    <Notice title={t('title')}>
      <ul>
        {notices.map((item, i) => {
          const options = optionTexts(item.options, locale).map((o) => o.value);
          const name = [localName(item, locale), ...options].join(' · ');
          return <li key={i}>{t(item.notice, { name })}</li>;
        })}
      </ul>
      <div>
        <button type="button" className={formStyles.linkButton} onClick={onDismiss}>
          {t('dismiss')}
        </button>
      </div>
    </Notice>
  );
}
