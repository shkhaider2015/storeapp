import { PickType } from '@nestjs/swagger';
import { ImageDto } from '../../media/dto/image.dto';

/** A processed image, as customers see it. */
export class StoreImageDto extends PickType(ImageDto, [
  'id',
  'altEn',
  'altUr',
  'blurDataUrl',
  'renditions',
] as const) {}
