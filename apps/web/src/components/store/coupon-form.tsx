'use client';

import {
  CouponPaymentRestriction,
  type CouponProblem,
  ErrorCode,
  formatMoney,
  type Locale,
} from '@storeapp/shared';
import { useFormik } from 'formik';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ClayButton } from '@/components/clay';
import { useErrorText } from '@/components/common/use-error-text';
import { type CartCoupon } from '@/features/cart/cart-api';
import { applyCouponSchema } from '@/forms/cart';
import { errorNumber, isApiError } from '@/lib/api/api-error';
import styles from './coupon-form.module.scss';
import { ErrorNotice } from './error-notice';
import { TextField } from './form-fields';
import { Notice } from './notice';
import formStyles from './store-form.module.scss';

/** Takes a coupon code, or shows the one in the cart and why it doesn't count, if so. */
export function CouponForm({
  coupon,
  error,
  onApply,
  onRemove,
  busy = false,
}: {
  coupon: CartCoupon | null;
  /** Why the last code was refused. */
  error?: unknown;
  /** Never rejects; the result comes back as `coupon` or `error`. */
  onApply: (code: string) => Promise<unknown>;
  onRemove: () => void;
  busy?: boolean;
}) {
  const t = useTranslations('store.cart.coupon');
  const tv = useTranslations('validation');
  const locale = useLocale() as Locale;
  const errorText = useErrorText();
  const schema = useMemo(() => applyCouponSchema(tv), [tv]);
  const formik = useFormik({
    initialValues: { code: '' },
    validationSchema: schema,
    // While typing half a code is not an error yet.
    validateOnChange: false,
    validateOnBlur: false,
    onSubmit: async ({ code }) => {
      await onApply(schema.cast({ code }).code);
    },
  });
  const minimum = (paisa: number) => t('minOrder', { amount: formatMoney(paisa, locale) });
  const problemText = (problem: CouponProblem, minOrderValue: number | null) =>
    problem === ErrorCode.COUPON_MIN_ORDER && minOrderValue
      ? minimum(minOrderValue)
      : errorText({ status: 409, code: problem, details: [] });

  if (coupon) {
    const { code, problem, paymentMethodRestriction: method } = coupon;
    return (
      <div className={styles.applied}>
        <div className={styles.row}>
          <span>{t.rich('applied', { code: () => <strong dir="ltr">{code}</strong> })}</span>
          <button
            type="button"
            className={formStyles.linkButton}
            aria-label={t('removeNamed', { code })}
            disabled={busy}
            onClick={onRemove}
          >
            {t('remove')}
          </button>
        </div>
        {problem ? (
          <Notice tone="error">{problemText(problem, coupon.minOrderValue)}</Notice>
        ) : method !== CouponPaymentRestriction.ANY ? (
          <span className={formStyles.lead}>{t(`only.${method}`)}</span>
        ) : null}
      </div>
    );
  }
  const minOrderValue = isApiError(error) ? errorNumber(error, 'minOrderValue') : null;
  return (
    <form onSubmit={formik.handleSubmit} noValidate className={formStyles.form}>
      <TextField
        formik={formik}
        name="code"
        label={t('label')}
        dir="ltr"
        autoComplete="off"
        autoCapitalize="characters"
      />
      <ErrorNotice
        error={error}
        texts={minOrderValue ? { [ErrorCode.COUPON_MIN_ORDER]: minimum(minOrderValue) } : undefined}
      />
      <ClayButton type="submit" variant="neutral" block disabled={busy}>
        {t('apply')}
      </ClayButton>
    </form>
  );
}
