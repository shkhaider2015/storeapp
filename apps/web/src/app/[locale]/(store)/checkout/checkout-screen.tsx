'use client';

import { ErrorCode, type Locale, PaymentMethod } from '@storeapp/shared';
import { toPkMobile } from '@storeapp/shared/phone';
import { useFormik } from 'formik';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ClayButton, ClayButtonLink, ClayCard, ClaySelect } from '@/components/clay';
import { CheckoutSummary } from '@/components/store/checkout-summary';
import { CodeForm } from '@/components/store/code-form';
import { CouponForm } from '@/components/store/coupon-form';
import { ErrorNotice } from '@/components/store/error-notice';
import { TextareaField, TextField } from '@/components/store/form-fields';
import { PaymentMethodPicker } from '@/components/store/payment-method-picker';
import { PlaceFields } from '@/components/store/place-fields';
import formStyles from '@/components/store/store-form.module.scss';
import {
  type Address,
  type CustomerProfile,
  useAddressesQuery,
  useCustomerProfileQuery,
} from '@/features/account/account-api';
import { useApplyCouponMutation, useRemoveCouponMutation } from '@/features/cart/cart-api';
import {
  type PlaceOrderBody,
  useCheckoutQuoteQuery,
  usePlaceOrderMutation,
  useRequestCheckoutCodeMutation,
  useVerifyCheckoutCodeMutation,
} from '@/features/checkout/checkout-api';
import { CART_PATH, orderPath } from '@/features/storefront/store-paths';
import { checkoutField, checkoutSchema, type CheckoutValues } from '@/forms/checkout';
import { serverFieldErrors } from '@/forms/server-errors';
import { useRouter } from '@/i18n/navigation';
import { type ApiErrorCode, isApiError } from '@/lib/api/api-error';
import { readCookie } from '@/lib/api/cookies';
import { CUSTOMER_CSRF_COOKIE } from '@/lib/customer-paths';
import { newIdempotencyKey } from '@/lib/idempotency-key';
import styles from './checkout-screen.module.scss';

const FORM_ID = 'checkout-form';

/** Something about the order is not as it was shown: ask the API again. */
const CHANGED: ReadonlySet<ApiErrorCode> = new Set<ApiErrorCode>([
  ErrorCode.CART_EMPTY,
  ErrorCode.CART_NOT_ORDERABLE,
  ErrorCode.TOTAL_CHANGED,
  ErrorCode.COD_NOT_AVAILABLE,
  ...Object.values(ErrorCode).filter((code) => code.startsWith('COUPON_')),
]);

/** From the cart to an order, with an account or without one. */
export function CheckoutScreen() {
  const t = useTranslations('store.checkout');
  // The API decides who somebody is; the cookie only saves guests two refused requests.
  // Null on the server, which cannot tell.
  const signedIn = useSyncExternalStore(
    () => () => undefined,
    () => Boolean(readCookie(CUSTOMER_CSRF_COOKIE)),
    () => null,
  );
  const profile = useCustomerProfileQuery(undefined, { skip: !signedIn });
  const addresses = useAddressesQuery(undefined, { skip: !signedIn });

  if (signedIn === null || profile.isLoading || addresses.isLoading) {
    return (
      <div className={styles.page}>
        <h1 className={formStyles.title}>{t('title')}</h1>
        <p role="status">{t('loading')}</p>
      </div>
    );
  }
  return <Checkout customer={profile.data ?? null} addresses={addresses.data ?? []} />;
}

const addressValues = (address: Address | undefined, contactPhone: string) => ({
  cityId: address?.city.id ?? '',
  area: address?.area ?? '',
  addressLine1: address?.addressLine1 ?? '',
  addressLine2: address?.addressLine2 ?? '',
  landmark: address?.landmark ?? '',
  postalCode: address?.postalCode ?? '',
  courierPhone: address && address.phoneE164 !== contactPhone ? address.phoneE164 : '',
});

function Checkout({
  customer,
  addresses,
}: {
  customer: CustomerProfile | null;
  addresses: readonly Address[];
}) {
  const t = useTranslations('store.checkout');
  const tv = useTranslations('validation');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [applyCoupon, applying] = useApplyCouponMutation();
  const [removeCoupon, couponRemoval] = useRemoveCouponMutation();
  const [requestCode] = useRequestCheckoutCodeMutation();
  const [verifyCode] = useVerifyCheckoutCodeMutation();
  const [placeOrder] = usePlaceOrderMutation();

  /** The number that was proved with a code, and the API's receipt for it. */
  const [proof, setProof] = useState<{ phone: string; token: string } | null>(null);
  const [askingCode, setAskingCode] = useState(false);
  /** The number the last code went to: it still works after going back to the form. */
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  /** The order exists; the cart is empty by now, which is nothing to tell. */
  const [leaving, setLeaving] = useState(false);
  /** The same order sent again (a double click, a lost answer) must not become a second one. */
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const codeTitle = useRef<HTMLHeadingElement>(null);

  const schema = useMemo(() => checkoutSchema(tv), [tv]);
  const saved = addresses.find((address) => address.isDefault) ?? addresses[0];
  const contactPhone = customer?.phoneE164 ?? '';
  const formik = useFormik<CheckoutValues>({
    initialValues: {
      fullName: customer?.fullName ?? saved?.fullName ?? '',
      phone: contactPhone,
      email: customer?.email ?? '',
      customerNote: '',
      paymentMethod: PaymentMethod.ONLINE,
      ...addressValues(saved, contactPhone),
    },
    validationSchema: schema,
    onSubmit: async () => {
      setError(null);
      if (quote?.phoneVerified) return place(proofToken);
      try {
        if (codeSentTo !== phone) {
          await requestCode({ phone: formik.values.phone, locale }).unwrap();
          setCodeSentTo(phone);
        }
        setAskingCode(true);
      } catch (err) {
        setError(err);
      }
    },
  });
  const { cityId, paymentMethod } = formik.values;
  const phone = toPkMobile(formik.values.phone);
  const proofToken = proof?.phone === phone ? proof?.token : undefined;
  const {
    data: quote,
    error: quoteError,
    isFetching,
    refetch,
  } = useCheckoutQuoteQuery(
    {
      cityId: cityId || undefined,
      paymentMethod,
      phone: phone ?? undefined,
      phoneVerificationToken: proofToken,
    },
    { refetchOnMountOrArgChange: true, skip: leaving },
  );

  // The button is far from the fields on a phone: go to what needs attention.
  const { submitCount, isSubmitting, errors } = formik;
  const handled = useRef(0);
  useEffect(() => {
    if (isSubmitting || submitCount === handled.current) return;
    handled.current = submitCount;
    if (!Object.keys(errors).length) return;
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [submitCount, isSubmitting, errors]);
  useEffect(() => {
    if (askingCode) codeTitle.current?.focus();
  }, [askingCode]);

  /** Never rejects: what goes wrong is shown on the form. */
  const place = async (token: string | undefined) => {
    if (!quote) return;
    const values = schema.cast(formik.values);
    const body: PlaceOrderBody = {
      fullName: values.fullName,
      phone: values.phone,
      email: values.email ?? null,
      address: {
        phone: values.courierPhone || undefined,
        cityId: values.cityId,
        area: values.area ?? null,
        addressLine1: values.addressLine1,
        addressLine2: values.addressLine2 ?? null,
        landmark: values.landmark ?? null,
        postalCode: values.postalCode || null,
      },
      customerNote: values.customerNote ?? null,
      paymentMethod: values.paymentMethod,
      locale,
      expectedTotal: quote.total,
      phoneVerificationToken: token ?? null,
    };
    const text = JSON.stringify(body);
    if (attempt.current?.body !== text) attempt.current = { body: text, key: newIdempotencyKey() };
    try {
      const { order, payment } = await placeOrder({
        body,
        idempotencyKey: attempt.current.key,
      }).unwrap();
      setLeaving(true);
      if (payment) window.location.assign(payment.redirectUrl);
      else router.replace(orderPath(order.orderNumber));
    } catch (err) {
      setAskingCode(false);
      setError(err);
      if (!isApiError(err)) return;
      if (err.code === ErrorCode.PHONE_NOT_VERIFIED) {
        // Our receipt has expired: the next try sends a new code.
        setProof(null);
        setCodeSentTo(null);
      }
      if (CHANGED.has(err.code)) void refetch();
      const mapped = serverFieldErrors<CheckoutValues>(
        {
          ...err,
          details: err.details.map((d) => ({ ...d, field: checkoutField(d.field ?? '') })),
        },
        tv,
        Object.keys(formik.values),
      );
      if (mapped) {
        formik.setErrors(mapped.errors);
        void formik.setTouched(mapped.touched, false);
      }
    }
  };

  if (leaving) return <p role="status">{t('leaving')}</p>;
  if (!quote) {
    return (
      <div className={styles.page}>
        <h1 className={formStyles.title}>{t('title')}</h1>
        {quoteError ? (
          <>
            <ErrorNotice error={quoteError} />
            <div>
              <ClayButton onClick={() => void refetch()}>{t('retry')}</ClayButton>
            </div>
          </>
        ) : (
          <p role="status">{t('loading')}</p>
        )}
      </div>
    );
  }
  if (!quote.lines.length) {
    return (
      <div className={styles.page}>
        <h1 className={formStyles.title}>{t('title')}</h1>
        <p className={formStyles.lead}>{t('empty')}</p>
        <div>
          <ClayButtonLink href="/">{t('browse')}</ClayButtonLink>
        </div>
      </div>
    );
  }

  const offer = quote.paymentMethods.find(({ method }) => method === paymentMethod);
  const lineProblem = quote.lines.some(({ problem }) => problem);
  const blocked = lineProblem || Boolean(quote.coupon?.problem) || !offer?.available;
  const online = paymentMethod === PaymentMethod.ONLINE;
  return (
    <div className={styles.page}>
      <h1 className={formStyles.title}>{t('title')}</h1>
      <div className={styles.layout}>
        {askingCode ? (
          <ClayCard as="section" className={formStyles.card} aria-labelledby="code-title">
            <h2
              id="code-title"
              ref={codeTitle}
              tabIndex={-1}
              className={`${formStyles.subtitle} ${styles.focusTarget}`}
            >
              {t('code.title')}
            </h2>
            <p className={formStyles.lead}>{t('code.lead')}</p>
            <CodeForm
              phone={formik.values.phone}
              submitLabel={t(online ? 'code.submitOnline' : 'code.submitCod')}
              onSubmit={async ({ code }) => {
                const { phoneVerificationToken: token } = await verifyCode({
                  phone: formik.values.phone,
                  code,
                }).unwrap();
                setProof({ phone: phone!, token });
                setCodeSentTo(null);
                await place(token);
              }}
              onResend={() => requestCode({ phone: formik.values.phone, locale }).unwrap()}
              onChangePhone={() => setAskingCode(false)}
            />
          </ClayCard>
        ) : (
          <form
            id={FORM_ID}
            ref={form}
            onSubmit={formik.handleSubmit}
            noValidate
            className={styles.sections}
          >
            <ClayCard as="section" className={formStyles.card}>
              <h2 className={formStyles.subtitle}>{t('contact.title')}</h2>
              <div className={formStyles.columns}>
                <TextField
                  formik={formik}
                  name="fullName"
                  label={t('contact.fullName')}
                  autoComplete="name"
                  dir="auto"
                  required
                />
                <TextField
                  formik={formik}
                  name="phone"
                  label={t('contact.phone')}
                  hint={t(quote.phoneVerified ? 'contact.phoneVerified' : 'contact.phoneHint')}
                  type="tel"
                  autoComplete="tel"
                  dir="ltr"
                  required
                />
                <TextField
                  formik={formik}
                  name="email"
                  label={t('contact.email')}
                  hint={t('contact.emailHint')}
                  type="email"
                  autoComplete="email"
                  dir="ltr"
                />
              </div>
            </ClayCard>
            <ClayCard as="section" className={formStyles.card}>
              <h2 className={formStyles.subtitle}>{t('delivery.title')}</h2>
              {addresses.length ? (
                <SavedAddresses
                  addresses={addresses}
                  initial={saved?.id ?? ''}
                  onChoose={(address) =>
                    void formik.setValues({
                      ...formik.values,
                      ...addressValues(address, phone ?? ''),
                      fullName: address?.fullName ?? formik.values.fullName,
                    })
                  }
                />
              ) : null}
              <PlaceFields formik={formik} />
              <div className={formStyles.columns}>
                <TextField
                  formik={formik}
                  name="courierPhone"
                  label={t('delivery.courierPhone')}
                  hint={t('delivery.courierPhoneHint')}
                  type="tel"
                  dir="ltr"
                />
              </div>
              <TextareaField
                formik={formik}
                name="customerNote"
                label={t('contact.note')}
                hint={t('contact.noteHint')}
                dir="auto"
              />
            </ClayCard>
            <ClayCard as="section" className={formStyles.card}>
              <PaymentMethodPicker
                offers={quote.paymentMethods}
                value={paymentMethod}
                onChange={(method) => void formik.setFieldValue('paymentMethod', method)}
              />
            </ClayCard>
          </form>
        )}
        <CheckoutSummary
          quote={quote}
          updating={isFetching}
          coupon={
            <CouponForm
              coupon={quote.coupon}
              error={applying.error}
              onApply={applyCoupon}
              onRemove={() => {
                applying.reset();
                void removeCoupon();
              }}
              busy={applying.isLoading || couponRemoval.isLoading || askingCode}
            />
          }
        >
          <ErrorNotice error={error ?? couponRemoval.error ?? quoteError} />
          {lineProblem ? (
            <ClayButtonLink href={CART_PATH} block>
              {t('backToCart')}
            </ClayButtonLink>
          ) : askingCode ? null : (
            <ClayButton
              type="submit"
              form={FORM_ID}
              variant="accent"
              block
              // Never order for an amount that is about to change.
              disabled={isSubmitting || isFetching || blocked}
            >
              {t(online ? 'submitOnline' : 'submitCod')}
            </ClayButton>
          )}
          {askingCode || lineProblem ? null : (
            <p className={formStyles.lead}>
              {t(quote.phoneVerified ? (online ? 'nextOnline' : 'nextCod') : 'nextCode')}
            </p>
          )}
        </CheckoutSummary>
      </div>
    </div>
  );
}

/** Fills the form from a saved address; it can still be changed for this order. */
function SavedAddresses({
  addresses,
  initial,
  onChoose,
}: {
  addresses: readonly Address[];
  initial: string;
  onChoose: (address: Address | undefined) => void;
}) {
  const t = useTranslations('store.checkout.delivery');
  const [id, setId] = useState(initial);
  return (
    <ClaySelect
      label={t('saved')}
      value={id}
      onChange={({ target }) => {
        setId(target.value);
        onChoose(addresses.find((address) => address.id === target.value));
      }}
    >
      {addresses.map((address) => (
        <option key={address.id} value={address.id}>
          {address.label ?? address.addressLine1}
        </option>
      ))}
      <option value="">{t('another')}</option>
    </ClaySelect>
  );
}
