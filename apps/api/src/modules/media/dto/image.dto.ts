import { ApiProperty } from '@nestjs/swagger';
import {
  IMAGE_RENDITION_NAMES,
  ImageLimits,
  ImagePurpose,
  type ImageRenditionName,
  ImageStatus,
  STAFF_IMAGE_PURPOSES,
} from '@storeapp/shared';
import { IsIn } from 'class-validator';
import { NullableTextField } from '../../../core/http/fields';

export class ImageRenditionDto {
  @ApiProperty({ enum: IMAGE_RENDITION_NAMES })
  name!: ImageRenditionName;

  @ApiProperty()
  width!: number;

  @ApiProperty()
  height!: number;

  @ApiProperty({ format: 'uri' })
  webpUrl!: string;

  @ApiProperty({ format: 'uri', description: 'For places without WebP, such as emails' })
  jpegUrl!: string;
}

export class ImageDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: Object.values(ImagePurpose) })
  purpose!: ImagePurpose;

  @ApiProperty({ enum: Object.values(ImageStatus), description: 'Show it once it is READY' })
  status!: ImageStatus;

  @ApiProperty({ description: 'Of the original, upright' })
  width!: number;

  @ApiProperty({ description: 'Of the original, upright' })
  height!: number;

  @ApiProperty({ type: String, nullable: true })
  altEn!: string | null;

  @ApiProperty({ type: String, nullable: true })
  altUr!: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'Tiny placeholder; null until READY' })
  blurDataUrl!: string | null;

  @ApiProperty({
    type: [ImageRenditionDto],
    description: 'Narrowest first; empty until READY. Small originals have fewer',
  })
  renditions!: ImageRenditionDto[];

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;
}

export class UpdateImageDto {
  @NullableTextField(ImageLimits.ALT_MAX, 'Describes the image for people who cannot see it')
  altEn?: string | null;

  @NullableTextField(ImageLimits.ALT_MAX)
  altUr?: string | null;
}

/** The form fields sent with the file. */
export class UploadImageDto {
  @ApiProperty({ enum: STAFF_IMAGE_PURPOSES })
  @IsIn(STAFF_IMAGE_PURPOSES)
  purpose!: ImagePurpose;

  @NullableTextField(ImageLimits.ALT_MAX)
  altEn?: string | null;

  @NullableTextField(ImageLimits.ALT_MAX)
  altUr?: string | null;
}

/** Documentation only: the whole multipart form. */
export class UploadImageFormDto extends UploadImageDto {
  @ApiProperty({
    type: String,
    format: 'binary',
    description: 'JPEG, PNG or WebP, at most 10 MB and 6000 x 6000 pixels',
  })
  file!: unknown;
}
