'use client';

import { DeleteOutlined, UploadOutlined } from '@ant-design/icons';
import {
  ErrorCode,
  IMAGE_MIME_TYPES,
  IMAGE_PURPOSE_RULES,
  ImageLimits,
  type ImagePurpose,
  ImageStatus,
} from '@storeapp/shared';
import { Button, Space, Upload } from 'antd';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import {
  type Image,
  isProcessing,
  useProcessedImage,
  useUploadImageMutation,
} from '@/features/media/images-api';
import { type ApiError } from '@/lib/api/api-error';
import { ImageThumbView } from './image-thumb';
import styles from './image-upload.module.scss';
import { useErrorText } from '@/components/common/use-error-text';

const MEGABYTE = 1024 * 1024;

/** The control itself: preview, choose, remove, and what is happening. */
export function ImageUploadView({
  id,
  image,
  purpose,
  uploading = false,
  error,
  onSelect,
  onRemove,
}: {
  id?: string;
  image: Image | null;
  purpose: ImagePurpose;
  uploading?: boolean;
  /** Translated. */
  error?: string;
  onSelect: (file: File) => void;
  onRemove: () => void;
}) {
  const t = useTranslations('admin.imageUpload');
  const status = uploading
    ? t('uploading')
    : image && isProcessing(image)
      ? t('processing')
      : undefined;
  const { minWidth } = IMAGE_PURPOSE_RULES[purpose];
  const problem = error ?? (image?.status === ImageStatus.FAILED ? t('failed') : undefined);
  return (
    <div className={styles.upload}>
      <ImageThumbView image={image} alt={t('preview')} size="large" />
      <div className={styles.body}>
        <Space wrap>
          <Upload
            id={id}
            accept={IMAGE_MIME_TYPES.join(',')}
            showUploadList={false}
            disabled={uploading}
            beforeUpload={(file) => {
              onSelect(file);
              // We send it ourselves, with the CSRF header and session refresh.
              return false;
            }}
          >
            <Button icon={<UploadOutlined />} loading={uploading}>
              {image ? t('replace') : t('choose')}
            </Button>
          </Upload>
          {image ? (
            <Button icon={<DeleteOutlined />} disabled={uploading} onClick={onRemove}>
              {t('remove')}
            </Button>
          ) : null}
        </Space>
        <p className={styles.hint}>
          {t('hint', {
            megabytes: ImageLimits.BYTES_MAX / MEGABYTE,
            min: IMAGE_PURPOSE_RULES[purpose].minLongSide,
            max: ImageLimits.SIDE_MAX,
          })}
          {minWidth > 1 ? ` ${t('minWidth', { min: minWidth })}` : null}
        </p>
        <p role="status" className={styles.hint}>
          {status}
        </p>
        {problem ? (
          <p role="alert" className={styles.error}>
            {problem}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** Uploads as soon as a file is chosen; the form saves the image's id. */
export function ImageUpload({
  id,
  value,
  purpose,
  onChange,
}: {
  id?: string;
  /** Null offers an empty control, also for adding to a list. */
  value: Image | null;
  purpose: ImagePurpose;
  onChange: (image: Image | null) => void;
}) {
  const errorText = useErrorText();
  const image = useProcessedImage(value);
  const [upload, { isLoading }] = useUploadImageMutation();
  const [error, setError] = useState<ApiError | { code: ErrorCode }>();

  const select = async (file: File) => {
    // The API decides; this only saves sending a file it is sure to refuse.
    if (file.size > ImageLimits.BYTES_MAX) {
      setError({ code: ErrorCode.PAYLOAD_TOO_LARGE });
      return;
    }
    setError(undefined);
    const result = await upload({ file, purpose });
    if (result.data) onChange(result.data);
    else setError(result.error as ApiError);
  };

  return (
    <ImageUploadView
      id={id}
      image={image}
      purpose={purpose}
      uploading={isLoading}
      error={error && errorText({ status: 0, details: [], ...error })}
      onSelect={(file) => void select(file)}
      onRemove={() => {
        setError(undefined);
        onChange(null);
      }}
    />
  );
}
