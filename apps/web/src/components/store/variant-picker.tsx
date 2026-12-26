'use client';

import { type Locale } from '@storeapp/shared';
import { useLocale, useTranslations } from 'next-intl';
import { type CSSProperties, useId } from 'react';
import { localLabel, localName } from '@/features/catalog/localized';
import { type StoreAxis, type StoreVariant } from '@/features/storefront/types';
import { chooseValue, valueState } from '@/features/storefront/variant-selection';
import styles from './variant-picker.module.scss';

/** One group of choices per axis (Colour, Size, Volume …), whatever the category defines. */
export function VariantPicker({
  axes,
  variants,
  selected,
  onSelect,
}: {
  axes: readonly StoreAxis[];
  variants: StoreVariant[];
  selected: StoreVariant;
  onSelect: (variant: StoreVariant) => void;
}) {
  const t = useTranslations('store.product');
  const locale = useLocale() as Locale;
  const id = useId();
  return (
    <div className={styles.picker}>
      {axes.map((axis, i) => {
        const unit = axis.unit ? ` ${axis.unit}` : '';
        const current = axis.values.find((v) => v.id === selected.valueIds[i]);
        return (
          <fieldset key={axis.code} className={styles.axis}>
            <legend className={styles.legend}>
              {localName(axis, locale)}
              {current ? (
                <span className={styles.chosen}>
                  <bdi>
                    {localLabel(current, locale)}
                    {unit}
                  </bdi>
                </span>
              ) : null}
            </legend>
            <div className={styles.values}>
              {axis.values.map((value) => {
                const state = valueState({ variants }, selected, i, value.id);
                return (
                  <label key={value.id} className={`${styles.value} ${styles[state]}`}>
                    <input
                      type="radio"
                      className={styles.input}
                      name={`${id}-${axis.code}`}
                      checked={value.id === current?.id}
                      onChange={() => onSelect(chooseValue({ variants }, selected, i, value.id))}
                    />
                    {value.colorHex ? (
                      <span
                        className={styles.swatch}
                        style={{ '--swatch': value.colorHex } as CSSProperties}
                        aria-hidden
                      />
                    ) : null}
                    <bdi>
                      {localLabel(value, locale)}
                      {unit}
                    </bdi>
                    {state === 'available' ? null : (
                      <span className={styles.hidden}>{t(`valueState.${state}`)}</span>
                    )}
                  </label>
                );
              })}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}
