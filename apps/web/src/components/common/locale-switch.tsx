'use client';

import { GlobalOutlined } from '@ant-design/icons';
import { type Locale, LOCALES } from '@storeapp/shared';
import { Button, type ButtonProps } from 'antd';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { usePathname, useRouter } from '@/i18n/navigation';
import styles from './locale-switch.module.scss';

/** Switches between English and Urdu on the same page (the other language's name shows). */
export function LocaleSwitch({
  className,
  size,
}: {
  className?: string;
  size?: ButtonProps['size'];
}) {
  const t = useTranslations('common.locale');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const other = LOCALES.find((l) => l !== locale)!;

  const switchLocale = () => {
    const query = search.toString();
    // Keep the fragment too: invite and reset links carry their token there.
    const href = `${pathname}${query ? `?${query}` : ''}${window.location.hash}`;
    router.replace(href, { locale: other });
  };

  return (
    <Button
      className={[styles.switch, className].filter(Boolean).join(' ')}
      size={size}
      type="text"
      icon={<GlobalOutlined />}
      onClick={switchLocale}
      aria-label={t('switchTo', { language: t(`name.${other}`) })}
      lang={other}
    >
      {t(`name.${other}`)}
    </Button>
  );
}
