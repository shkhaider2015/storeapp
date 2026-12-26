import { useTranslations } from 'next-intl';
import { ClayButtonLink } from '@/components/clay';
import { Notice } from './notice';
import styles from './store-form.module.scss';

/** The end of a password reset: every session is over, sign in again. */
export function PasswordChanged() {
  const t = useTranslations('store.auth.reset');
  return (
    <>
      <h1 className={styles.title}>{t('doneTitle')}</h1>
      <Notice tone="success">{t('doneDescription')}</Notice>
      <ClayButtonLink href="/login" variant="accent" block>
        {t('signIn')}
      </ClayButtonLink>
    </>
  );
}
