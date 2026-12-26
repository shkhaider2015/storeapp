import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import {
  CSRF_SCHEME,
  CUSTOMER_COOKIE_SCHEME,
  CustomerOrGuest,
  OptionalCustomer,
} from '../../../core/auth/auth.decorators';
import { type AuthenticatedCustomer } from '../../../core/auth/authenticated-customer';
import {
  ApiEnvelopeResponse,
  ApiErrorResponses,
} from '../../../core/swagger/api-responses.decorator';
import { AuthRateLimit } from '../../../core/throttling/auth-rate-limit.decorator';
import { CartCookie } from '../cart-cookie';
import {
  AddCartItemDto,
  ApplyCouponDto,
  CartDto,
  toCartDto,
  UpdateCartItemDto,
} from '../dto/cart.dto';
import { type CartOwner, CartService, type CartView } from '../services/cart.service';

/**
 * The cart of this browser: a guest's, by its own cookie, or the signed-in customer's.
 * Every route answers with the whole cart, priced now. A customer whose access token has
 * expired gets 401, not an empty guest cart: the web app refreshes the session and retries.
 */
@ApiTags('store: cart')
@Controller('store/cart')
@CustomerOrGuest({ expired: 'refuse' })
@ApiSecurity({}) // Guests need nothing.
@ApiSecurity({ [CUSTOMER_COOKIE_SCHEME]: [], [CSRF_SCHEME]: [] })
export class StoreCartController {
  constructor(
    private readonly cart: CartService,
    private readonly cookie: CartCookie,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'The cart with live prices and stock warnings',
    description: 'The first request after signing in adds the guest cart to the customer\u2019s.',
  })
  @ApiEnvelopeResponse(CartDto)
  @ApiErrorResponses(401, 429)
  get(
    @OptionalCustomer() customer: AuthenticatedCustomer | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CartDto> {
    return this.answer(req, res, customer, (owner) => this.cart.get(owner));
  }

  @Post('items')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Add a variant, or more of one',
    description:
      '404 when it is not for sale. 409 INSUFFICIENT_STOCK, QUANTITY_LIMIT_REACHED or CART_FULL. ' +
      'A cart does not reserve stock.',
  })
  @ApiEnvelopeResponse(CartDto)
  @ApiErrorResponses(400, 401, 403, 404, 409, 429)
  add(
    @Body() { variantId, quantity }: AddCartItemDto,
    @OptionalCustomer() customer: AuthenticatedCustomer | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CartDto> {
    return this.answer(req, res, customer, (owner) => this.cart.add(owner, variantId, quantity));
  }

  @Patch('items/:variantId')
  @ApiOperation({
    summary: 'Change a quantity',
    description: 'Lowering it always works. 409 INSUFFICIENT_STOCK or QUANTITY_LIMIT_REACHED.',
  })
  @ApiEnvelopeResponse(CartDto)
  @ApiErrorResponses(400, 401, 403, 404, 409, 429)
  update(
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() { quantity }: UpdateCartItemDto,
    @OptionalCustomer() customer: AuthenticatedCustomer | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CartDto> {
    return this.answer(req, res, customer, (owner) =>
      this.cart.setQuantity(owner, variantId, quantity),
    );
  }

  @Delete('items/:variantId')
  @ApiOperation({ summary: 'Take a variant out' })
  @ApiEnvelopeResponse(CartDto)
  @ApiErrorResponses(400, 401, 403, 429)
  remove(
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @OptionalCustomer() customer: AuthenticatedCustomer | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CartDto> {
    return this.answer(req, res, customer, (owner) => this.cart.remove(owner, variantId));
  }

  @Put('coupon')
  // Codes can be guessed.
  @AuthRateLimit()
  @ApiOperation({
    summary: 'Apply a coupon, replacing the current one',
    description:
      '404 COUPON_NOT_FOUND, or 409 with the reason: COUPON_NOT_STARTED, COUPON_EXPIRED, COUPON_USED_UP, ' +
      'COUPON_ALREADY_USED, COUPON_NOT_APPLICABLE, COUPON_MIN_ORDER (`minOrderValue` in `details`). ' +
      'Not final: it is checked again when the order is placed.',
  })
  @ApiEnvelopeResponse(CartDto)
  @ApiErrorResponses(400, 401, 403, 404, 409, 429)
  applyCoupon(
    @Body() { code }: ApplyCouponDto,
    @OptionalCustomer() customer: AuthenticatedCustomer | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CartDto> {
    return this.answer(req, res, customer, (owner) => this.cart.applyCoupon(owner, code));
  }

  @Delete('coupon')
  @ApiOperation({ summary: 'Take the coupon off' })
  @ApiEnvelopeResponse(CartDto)
  @ApiErrorResponses(401, 403, 429)
  removeCoupon(
    @OptionalCustomer() customer: AuthenticatedCustomer | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CartDto> {
    return this.answer(req, res, customer, (owner) => this.cart.removeCoupon(owner));
  }

  private async answer(
    req: Request,
    res: Response,
    customer: AuthenticatedCustomer | undefined,
    work: (owner: CartOwner) => Promise<CartView>,
  ): Promise<CartDto> {
    const view = await work({
      customerId: customer?.id ?? null,
      guestCartId: this.cookie.read(req),
    });
    this.cookie.write(req, res, view.guestCartId);
    return toCartDto(view);
  }
}
