'use client';

import { CartLimits, CartLineProblem, formatMoney, type Locale } from '@storeapp/shared';
import { useLocale, useTranslations } from 'next-intl';
import { MediaImage } from '@/components/common/media-image';
import { ClayStepper } from '@/components/clay';
import { type CartLine as Line } from '@/features/cart/cart-api';
import { optionTexts } from '@/features/cart/option-text';
import { useSettledValue } from '@/features/cart/use-settled-value';
import { localName } from '@/features/catalog/localized';
import { variantPath } from '@/features/storefront/store-paths';
import { Link } from '@/i18n/navigation';
import styles from './cart-line.module.scss';
import { Price } from './price';
import formStyles from './store-form.module.scss';

/** One item of the cart: what it is, how many, and what is wrong with it. */
export function CartLine({
  line,
  onQuantity,
  onRemove,
  removing = false,
}: {
  line: Line;
  /** Called once the customer stops clicking; settles when the API has answered. */
  onQuantity: (quantity: number) => Promise<unknown>;
  onRemove: () => void;
  removing?: boolean;
}) {
  const t = useTranslations('store.cart');
  const locale = useLocale() as Locale;
  const [quantity, setQuantity] = useSettledValue(line.quantity, onQuantity);
  const name = localName(line, locale);
  const { image, problem } = line;
  const sellable =
    problem !== CartLineProblem.UNAVAILABLE && problem !== CartLineProblem.OUT_OF_STOCK;
  return (
    <li className={styles.line}>
      <div className={styles.picture}>
        {image?.renditions.length ? <MediaImage image={image} alt="" fill sizes="80px" /> : null}
      </div>
      <div className={styles.text}>
        <h2 className={styles.name}>
          {problem === CartLineProblem.UNAVAILABLE ? (
            name
          ) : (
            <Link href={variantPath(line.slug, line.sku)}>{name}</Link>
          )}
        </h2>
        {line.options.length ? (
          <dl className={styles.options}>
            {optionTexts(line.options, locale).map((option) => (
              <div key={option.name}>
                <dt>{t('optionName', { name: option.name })}</dt>{' '}
                <dd>
                  <bdi>{option.value}</bdi>
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
        <Price min={line.unitPrice} compareAt={line.compareAtPrice} />
        {line.isReturnable ? null : <p className={styles.small}>{t('finalSale')}</p>}
        {problem ? <p className={styles.problem}>{t(`problem.${problem}`)}</p> : null}
      </div>
      <div className={styles.controls}>
        {sellable ? (
          <ClayStepper
            value={quantity}
            max={CartLimits.LINE_QUANTITY_MAX}
            onChange={setQuantity}
            label={t('quantityOf', { name })}
            decreaseLabel={t('decreaseOf', { name })}
            increaseLabel={t('increaseOf', { name })}
          />
        ) : null}
        <button
          type="button"
          className={formStyles.linkButton}
          disabled={removing}
          aria-label={t('removeNamed', { name })}
          onClick={onRemove}
        >
          {t('remove')}
        </button>
        {sellable ? (
          <bdi className={styles.subtotal}>{formatMoney(line.subtotal, locale)}</bdi>
        ) : null}
      </div>
    </li>
  );
}
