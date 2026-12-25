'use client';

import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  DeleteOutlined,
  EditOutlined,
} from '@ant-design/icons';
import { ImagePurpose, type Locale, ProductLimits } from '@storeapp/shared';
import { App, Button, Empty, Modal, Space, Tag, Typography } from 'antd';
import { useFormik } from 'formik';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { BilingualField } from '@/components/admin/bilingual-field';
import { FormikForm } from '@/components/admin/formik-form';
import { ImageThumbView } from '@/components/admin/image-thumb';
import { ImageUpload } from '@/components/admin/image-upload';
import { shifted } from '@/features/catalog/category-tree';
import { type Product, useReplaceProductImagesMutation } from '@/features/catalog/products-api';
import { type Image, useProcessedImage, useUpdateImageMutation } from '@/features/media/images-api';
import { altTextSchema } from '@/forms/product';
import styles from '../../catalog.module.scss';

/** The product's pictures in order. Uploads are kept once the gallery is saved. */
export function GalleryForm({ product, readOnly }: { product: Product; readOnly: boolean }) {
  const t = useTranslations('admin.products.gallery');
  const { message } = App.useApp();
  const [replace, { error, isLoading }] = useReplaceProductImagesMutation();
  const [images, setImages] = useState<Image[]>(product.images);
  const [describing, setDescribing] = useState<Image | null>(null);
  const saved = product.images.map((image) => image.id).join();
  const dirty = images.map((image) => image.id).join() !== saved;

  const save = async () => {
    try {
      await replace({
        id: product.id,
        version: product.version,
        imageIds: images.map((image) => image.id),
      }).unwrap();
      void message.success(t('saved'));
    } catch {
      // Shown by ApiErrorAlert.
    }
  };

  return (
    <>
      <Typography.Paragraph type="secondary">{t('hint')}</Typography.Paragraph>
      <ApiErrorAlert error={error} className={styles.alert} />
      {images.length ? (
        <ol className={styles.gallery}>
          {images.map((image, index) => (
            <GalleryItem
              key={image.id}
              image={image}
              number={index + 1}
              count={images.length}
              readOnly={readOnly}
              onMove={(by) => setImages((current) => shifted(current, index, by) ?? current)}
              onRemove={() =>
                setImages((current) => current.filter((other) => other.id !== image.id))
              }
              onDescribe={() => setDescribing(image)}
            />
          ))}
        </ol>
      ) : (
        <Empty className={styles.section} description={t('empty')} />
      )}
      {readOnly ? null : (
        <>
          <section className={styles.section}>
            <Typography.Title level={5} className={styles.sectionTitle}>
              {t('add')}
            </Typography.Title>
            {images.length < ProductLimits.IMAGES_MAX ? (
              <ImageUpload
                purpose={ImagePurpose.CATALOG}
                value={null}
                onChange={(image) => image && setImages((current) => [...current, image])}
              />
            ) : (
              <p>{t('full', { max: ProductLimits.IMAGES_MAX })}</p>
            )}
          </section>
          <Space>
            <Button
              type="primary"
              loading={isLoading}
              disabled={!dirty}
              onClick={() => void save()}
            >
              {t('save')}
            </Button>
            <span role="status">{dirty ? t('unsaved') : null}</span>
          </Space>
        </>
      )}
      {describing ? (
        <AltTextModal
          image={describing}
          onSaved={(image) =>
            setImages((current) => current.map((other) => (other.id === image.id ? image : other)))
          }
          onClose={() => setDescribing(null)}
        />
      ) : null}
    </>
  );
}

function GalleryItem({
  image,
  number,
  count,
  readOnly,
  onMove,
  onRemove,
  onDescribe,
}: {
  image: Image;
  number: number;
  count: number;
  readOnly: boolean;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
  onDescribe: () => void;
}) {
  const t = useTranslations('admin.products.gallery');
  const locale = useLocale() as Locale;
  const current = useProcessedImage(image);
  const alt = (locale === 'ur' && image.altUr) || image.altEn || t('image', { number });
  return (
    <li className={styles.galleryItem}>
      <ImageThumbView image={current} alt={alt} size="large" />
      {readOnly ? null : (
        <Space size={4}>
          <Button
            size="small"
            icon={<ArrowLeftOutlined className="sa-mirror" />}
            aria-label={t('earlier', { number })}
            disabled={number === 1}
            onClick={() => onMove(-1)}
          />
          <Button
            size="small"
            icon={<ArrowRightOutlined className="sa-mirror" />}
            aria-label={t('later', { number })}
            disabled={number === count}
            onClick={() => onMove(1)}
          />
          <Button
            size="small"
            icon={<EditOutlined />}
            aria-label={t('describe', { number })}
            onClick={onDescribe}
          />
          <Button
            size="small"
            danger
            icon={<DeleteOutlined />}
            aria-label={t('remove', { number })}
            onClick={onRemove}
          />
        </Space>
      )}
      {number === 1 ? <Tag color="processing">{t('first')}</Tag> : null}
    </li>
  );
}

function AltTextModal({
  image,
  onSaved,
  onClose,
}: {
  image: Image;
  onSaved: (image: Image) => void;
  onClose: () => void;
}) {
  const t = useTranslations('admin.products.gallery.alt');
  const tv = useTranslations('validation');
  const { message } = App.useApp();
  const [update, { error }] = useUpdateImageMutation();
  const schema = useMemo(() => altTextSchema(tv), [tv]);
  const formik = useFormik({
    initialValues: { altEn: image.altEn ?? '', altUr: image.altUr ?? '' },
    validationSchema: schema,
    onSubmit: async (values) => {
      try {
        onSaved(await update({ id: image.id, ...schema.cast(values) }).unwrap());
        void message.success(t('saved'));
        onClose();
      } catch {
        // Shown by ApiErrorAlert.
      }
    },
  });
  return (
    <Modal
      open
      width={720}
      title={t('title')}
      okText={t('save')}
      cancelText={t('cancel')}
      confirmLoading={formik.isSubmitting}
      onOk={() => void formik.submitForm()}
      onCancel={onClose}
    >
      <p>{t('hint')}</p>
      <FormikForm formik={formik}>
        <ApiErrorAlert error={error} className={styles.alert} />
        <BilingualField formik={formik} name="alt" label={t('label')} urduOptional />
      </FormikForm>
    </Modal>
  );
}
