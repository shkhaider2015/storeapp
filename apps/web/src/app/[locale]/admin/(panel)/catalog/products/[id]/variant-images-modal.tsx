'use client';

import { type Locale, ProductLimits } from '@storeapp/shared';
import { App, Empty, Form, Modal, Select } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { ImagePicker } from '@/components/admin/image-picker';
import { combinationLabel } from '@/features/catalog/product-form';
import {
  type Product,
  type ProductVariant,
  useReplaceVariantImagesMutation,
} from '@/features/catalog/products-api';
import styles from '../../catalog.module.scss';

/** Stands for "only this variant"; the other choices are value ids. */
const ONLY_THIS = 'only';

interface VariantProps {
  product: Product;
  variant: ProductVariant;
  onClose: () => void;
}

/** Which gallery images show a variant, or every variant with the same colour, size … */
export function VariantImagesModal({
  variant,
  ...props
}: Omit<VariantProps, 'variant'> & { variant: ProductVariant | null }) {
  // Mounted per variant, so each opening starts from what is saved.
  return variant ? <ImagesForm key={variant.id} variant={variant} {...props} /> : null;
}

function ImagesForm({ product, variant, onClose }: VariantProps) {
  const t = useTranslations('admin.products.variants');
  const locale = useLocale() as Locale;
  const { message } = App.useApp();
  const [replace, { error, isLoading }] = useReplaceVariantImagesMutation();
  const [imageIds, setImageIds] = useState(variant.imageIds);
  // Pictures mostly differ by colour, so that is offered first.
  const [applyTo, setApplyTo] = useState(
    variant.values.find((value) => value.colorHex)?.valueId ?? ONLY_THIS,
  );
  const labelOf = (values: ProductVariant['values']) =>
    combinationLabel(values, product.axes, locale);

  const save = async () => {
    try {
      await replace({
        id: product.id,
        variantId: variant.id,
        version: variant.version,
        imageIds,
        ...(applyTo !== ONLY_THIS && { sameValueId: applyTo }),
      }).unwrap();
      void message.success(t('imagePicker.saved'));
      onClose();
    } catch {
      // Shown by ApiErrorAlert.
    }
  };

  return (
    <Modal
      open
      width={720}
      title={t('imagePicker.title', { name: labelOf(variant.values) || t('single') })}
      okText={t('save')}
      cancelText={t('cancel')}
      okButtonProps={{
        disabled: !product.images.length || imageIds.length > ProductLimits.VARIANT_IMAGES_MAX,
      }}
      confirmLoading={isLoading}
      onOk={() => void save()}
      onCancel={onClose}
    >
      <ApiErrorAlert error={error} className={styles.alert} />
      {product.images.length ? (
        <>
          <p>{t('imagePicker.hint')}</p>
          <ImagePicker
            images={product.images}
            value={imageIds}
            label={(number) => t('imagePicker.image', { number })}
            onChange={setImageIds}
          />
          {variant.values.length ? (
            <Form layout="vertical" component={false}>
              <Form.Item label={t('imagePicker.applyTo')} htmlFor="variant-images-apply">
                <Select<string>
                  id="variant-images-apply"
                  value={applyTo}
                  onChange={setApplyTo}
                  options={[
                    { value: ONLY_THIS, label: t('imagePicker.onlyThis') },
                    ...variant.values.map((value) => ({
                      value: value.valueId,
                      label: t('imagePicker.sameValue', { value: labelOf([value]) }),
                    })),
                  ]}
                />
              </Form.Item>
            </Form>
          ) : null}
        </>
      ) : (
        <Empty description={t('imagePicker.empty')} />
      )}
    </Modal>
  );
}
