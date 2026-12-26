'use client';

import { CustomerCancelReason, OrderLimits } from '@storeapp/shared';
import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { ClayButton, ClayCard } from '@/components/clay';
import { cancelOrderSchema } from '@/forms/checkout';
import { ErrorNotice } from './error-notice';
import { SelectField, TextareaField } from './form-fields';
import styles from './store-form.module.scss';

/** Cancels an order that nobody has started on, after asking why. */
export function OrderCancel({
  paid,
  error,
  onCancel,
}: {
  /** The money has to go back. */
  paid: boolean;
  error?: unknown;
  /** Never rejects; a failure comes back as `error`. */
  onCancel: (input: { reason: CustomerCancelReason; note: string | null }) => Promise<unknown>;
}) {
  const t = useTranslations('store.order.cancel');
  const tv = useTranslations('validation');
  const [asking, setAsking] = useState(false);
  const schema = useMemo(() => cancelOrderSchema(tv), [tv]);
  const formik = useFormik({
    initialValues: { reason: '', note: '' },
    validationSchema: schema,
    onSubmit: async (values) => {
      const { reason, note } = schema.cast(values);
      await onCancel({ reason: reason as CustomerCancelReason, note: note ?? null });
    },
  });

  if (!asking) {
    return (
      <div>
        <button type="button" className={styles.linkButton} onClick={() => setAsking(true)}>
          {t('open')}
        </button>
      </div>
    );
  }
  return (
    <ClayCard as="section" className={styles.card} aria-labelledby="cancel-title">
      <h2 id="cancel-title" className={styles.subtitle}>
        {t('title')}
      </h2>
      <p className={styles.lead}>{t(paid ? 'leadPaid' : 'lead')}</p>
      <form onSubmit={formik.handleSubmit} noValidate className={styles.form}>
        <SelectField formik={formik} name="reason" label={t('reason')} required>
          <option value="">{t('choose')}</option>
          {Object.values(CustomerCancelReason).map((reason) => (
            <option key={reason} value={reason}>
              {t(`reasons.${reason}`)}
            </option>
          ))}
        </SelectField>
        <TextareaField
          formik={formik}
          name="note"
          label={t('note')}
          maxLength={OrderLimits.NOTE_MAX}
          dir="auto"
        />
        <ErrorNotice error={error} />
        <div className={styles.actions}>
          <ClayButton type="submit" disabled={formik.isSubmitting}>
            {t('submit')}
          </ClayButton>
          <ClayButton variant="neutral" onClick={() => setAsking(false)}>
            {t('keep')}
          </ClayButton>
        </div>
      </form>
    </ClayCard>
  );
}
