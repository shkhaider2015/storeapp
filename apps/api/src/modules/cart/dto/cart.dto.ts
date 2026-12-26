import { ApiProperty } from '@nestjs/swagger';
import {
  CartLimits,
  CartLineProblem,
  CartMergeNotice,
  CouponPaymentRestriction,
  type CouponProblem,
  CouponType,
  ErrorCode,
} from '@storeapp/shared';
import { IsUUID } from 'class-validator';
import { IntField } from '../../../core/http/fields';
import { type VariantOffer } from '../../catalog/services/variant-offers.service';
import { CouponCodeField } from '../../coupons/dto/coupon.dto';
import { StoreImageDto } from '../../storefront/dto/store-image.dto';
import { toStoreImage } from '../../storefront/storefront.mapper';
import { type CartView } from '../services/cart.service';

const COUPON_PROBLEMS = Object.values(ErrorCode).filter((c) => c.startsWith('COUPON_'));

export class CartOptionDto {
  @ApiProperty({ example: 'Size' })
  nameEn!: string;

  @ApiProperty({ type: String, nullable: true })
  nameUr!: string | null;

  @ApiProperty({ example: 'M' })
  labelEn!: string;

  @ApiProperty({ type: String, nullable: true })
  labelUr!: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'ml' })
  unit!: string | null;
}

export class CartProductDto {
  @ApiProperty()
  slug!: string;

  @ApiProperty()
  nameEn!: string;

  @ApiProperty({ type: String, nullable: true })
  nameUr!: string | null;

  @ApiProperty({ type: [CartOptionDto], description: 'What was chosen, e.g. size and colour' })
  options!: CartOptionDto[];

  @ApiProperty({ type: StoreImageDto, nullable: true })
  image!: StoreImageDto | null;
}

export class CartLineDto extends CartProductDto {
  @ApiProperty({ format: 'uuid' })
  variantId!: string;

  @ApiProperty({ description: 'Opens the product with this variant chosen' })
  sku!: string;

  @ApiProperty({ type: 'integer', minimum: 1 })
  quantity!: number;

  @ApiProperty({ type: 'integer', description: 'Paisa, now' })
  unitPrice!: number;

  @ApiProperty({ type: 'integer', nullable: true, description: 'Paisa: the crossed-out price' })
  compareAtPrice!: number | null;

  @ApiProperty({ type: 'integer', description: 'Paisa; 0 for what cannot be bought' })
  subtotal!: number;

  @ApiProperty({ type: 'integer', description: 'Paisa: its share of the discount' })
  discount!: number;

  @ApiProperty({ description: 'False: show the final sale note' })
  isReturnable!: boolean;

  @ApiProperty({
    enum: CartLineProblem,
    enumName: 'CartLineProblem',
    nullable: true,
    description: 'Must be solved before checkout',
  })
  problem!: CartLineProblem | null;
}

export class CartCouponDto {
  @ApiProperty()
  code!: string;

  @ApiProperty({ enum: CouponType, enumName: 'CouponType', nullable: true })
  type!: CouponType | null;

  @ApiProperty({ enum: CouponPaymentRestriction, enumName: 'CouponPaymentRestriction' })
  paymentMethodRestriction!: CouponPaymentRestriction;

  @ApiProperty({
    enum: COUPON_PROBLEMS,
    enumName: 'CouponProblem',
    nullable: true,
    description: 'Why it takes nothing off now. It works again once that is solved',
  })
  problem!: CouponProblem | null;

  @ApiProperty({ type: 'integer', nullable: true, description: 'Paisa' })
  minOrderValue!: number | null;
}

export class CartMergeNoticeDto extends CartProductDto {
  @ApiProperty({ enum: CartMergeNotice, enumName: 'CartMergeNotice' })
  notice!: CartMergeNotice;
}

export class CartDto {
  @ApiProperty({ type: [CartLineDto] })
  lines!: CartLineDto[];

  @ApiProperty({ type: 'integer', description: 'Units, for the badge on the cart button' })
  itemCount!: number;

  @ApiProperty({ type: CartCouponDto, nullable: true })
  coupon!: CartCouponDto | null;

  @ApiProperty({ type: 'integer', description: 'Paisa' })
  subtotal!: number;

  @ApiProperty({ type: 'integer', description: 'Paisa' })
  discountTotal!: number;

  @ApiProperty({
    type: 'integer',
    description: 'Paisa, without delivery: that depends on the city, at checkout',
  })
  total!: number;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description:
      'Paisa still missing for free delivery; 0 = reached. Null when it depends on the city or there is none',
  })
  freeShippingRemaining!: number | null;

  @ApiProperty({ description: 'There are items and no line has a problem' })
  canCheckout!: boolean;

  @ApiProperty({
    type: [CartMergeNoticeDto],
    description:
      'Once, after signing in: guest items that did not fit into the account\u2019s cart',
  })
  mergeNotices!: CartMergeNoticeDto[];
}

function toCartProduct(offer: VariantOffer): CartProductDto {
  const { slug, nameEn, nameUr, options, image } = offer;
  return { slug, nameEn, nameUr, options, image: toStoreImage(image) };
}

export function toCartDto({ quote, freeShippingThreshold, merged }: CartView): CartDto {
  const itemsTotal = quote.subtotal - quote.discountTotal;
  const lines = quote.lines.flatMap(({ offer, ...line }) =>
    offer
      ? {
          ...toCartProduct(offer),
          variantId: line.variantId,
          sku: offer.sku,
          quantity: line.quantity,
          unitPrice: offer.price,
          compareAtPrice: offer.compareAtPrice,
          subtotal: line.subtotal,
          discount: line.discount,
          isReturnable: offer.isReturnable,
          problem: line.problem,
        }
      : [],
  );
  return {
    lines,
    itemCount: lines.reduce((sum, line) => sum + line.quantity, 0),
    coupon: quote.coupon && {
      code: quote.coupon.code,
      type: quote.coupon.coupon?.type ?? null,
      paymentMethodRestriction:
        quote.coupon.coupon?.paymentMethodRestriction ?? CouponPaymentRestriction.ANY,
      problem: quote.coupon.problem,
      minOrderValue: quote.coupon.coupon?.minOrderValue ?? null,
    },
    subtotal: quote.subtotal,
    discountTotal: quote.discountTotal,
    total: quote.total,
    freeShippingRemaining:
      freeShippingThreshold === null ? null : Math.max(0, freeShippingThreshold - itemsTotal),
    canCheckout: lines.length > 0 && lines.every((line) => line.problem === null),
    mergeNotices: merged.flatMap(({ offer, notice }) =>
      offer ? { ...toCartProduct(offer), notice } : [],
    ),
  };
}

const quantity = { min: 1, max: CartLimits.LINE_QUANTITY_MAX };

export class AddCartItemDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  variantId!: string;

  @IntField({ ...quantity, description: 'Added to what the cart holds' })
  quantity!: number;
}

export class UpdateCartItemDto {
  @IntField({ ...quantity, description: 'The new quantity' })
  quantity!: number;
}

export class ApplyCouponDto {
  @CouponCodeField()
  code!: string;
}
