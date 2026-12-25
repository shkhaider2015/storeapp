'use client';

import { Checkbox } from 'antd';
import { type Image } from '@/features/media/images-api';
import { ImageThumbView } from './image-thumb';
import styles from './image-picker.module.scss';

/** Tick some of these images; `value` keeps the order they were ticked in. */
export function ImagePicker({
  images,
  value,
  label,
  onChange,
}: {
  images: readonly Image[];
  value: readonly string[];
  /** Names each image, from its number in the list. */
  label: (number: number) => string;
  onChange: (ids: string[]) => void;
}) {
  return (
    <ul className={styles.list}>
      {images.map((image, index) => (
        <li key={image.id}>
          <label className={styles.option}>
            <ImageThumbView image={image} alt="" size="large" />
            <Checkbox
              checked={value.includes(image.id)}
              onChange={({ target }) =>
                onChange(
                  target.checked ? [...value, image.id] : value.filter((id) => id !== image.id),
                )
              }
            >
              {label(index + 1)}
            </Checkbox>
          </label>
        </li>
      ))}
    </ul>
  );
}
