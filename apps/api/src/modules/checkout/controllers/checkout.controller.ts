import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ClsService } from 'nestjs-cls';
import {
  CSRF_SCHEME,
  CUSTOMER_COOKIE_SCHEME,
  CustomerOrGuest,
  OptionalCustomer,
} from '../../../core/auth/auth.decorators';
import { type AuthenticatedCustomer } from '../../../core/auth/authenticated-customer';
import { type RequestContextStore } from '../../../core/context/request-context';
import { Idempotent } from '../../../core/idempotency/idempotent.decorator';
import {
  ApiEnvelopeResponse,
  ApiErrorResponses,
} from '../../../core/swagger/api-responses.decorator';
import { AuthRateLimit } from '../../../core/throttling/auth-rate-limit.decorator';
import { CartCookie } from '../../cart/cart-cookie';
import { type CartOwner } from '../../cart/services/cart.service';
import { OrderAccessCookie } from '../../orders/order-access-cookie';
import {
  CheckoutCodeDto,
  CheckoutCodeRequestDto,
  CheckoutQuoteDto,
  CheckoutQuoteRequestDto,
  PhoneProofDto,
  PlacedOrderDto,
  PlaceOrderDto,
  toCheckoutQuoteDto,
  toPlacedOrderDto,
  toPlaceOrderInput,
} from '../dto/checkout.dto';
import { CheckoutService } from '../services/checkout.service';
import { PhoneProofService } from '../services/phone-proof.service';

/** Turns this browser's cart into an order (docs/11-workflows.md §1). */
@ApiTags('store: checkout')
@Controller('store/checkout')
@CustomerOrGuest({ expired: 'refuse' })
@ApiSecurity({}) // Guests need nothing.
@ApiSecurity({ [CUSTOMER_COOKIE_SCHEME]: [], [CSRF_SCHEME]: [] })
export class CheckoutController {
  constructor(
    private readonly checkout: CheckoutService,
    private readonly proofs: PhoneProofService,
    private readonly cartCookie: CartCookie,
    private readonly orderAccess: OrderAccessCookie,
    private readonly cls: ClsService<RequestContextStore>,
  ) {}

  @Post('quote')
  @HttpCode(200)
  @ApiOperation({
    summary: 'What the cart would cost with these choices',
    description:
      'Changes nothing. Call it again after every choice. Whether a phone is blocked for cash ' +
      'on delivery is only told once the phone is proved.',
  })
  @ApiEnvelopeResponse(CheckoutQuoteDto)
  @ApiErrorResponses(400, 401, 403, 429)
  async quote(
    @Body() body: CheckoutQuoteRequestDto,
    @OptionalCustomer() customer: AuthenticatedCustomer | undefined,
    @Req() req: Request,
  ): Promise<CheckoutQuoteDto> {
    return toCheckoutQuoteDto(
      await this.checkout.quote(this.owner(req, customer), {
        cityId: body.cityId ?? null,
        paymentMethod: body.paymentMethod ?? null,
        phoneE164: body.phone ?? null,
        phoneVerificationToken: body.phoneVerificationToken,
      }),
    );
  }

  @Post('otp')
  @HttpCode(202)
  @AuthRateLimit()
  @ApiOperation({
    summary: 'Text a code to the phone of the order',
    description:
      'For every order, paid online or on delivery, unless the quote says `phoneVerified`. One ' +
      'code a minute: then 429 OTP_RATE_LIMITED with `retryAfterSeconds` in `details`.',
  })
  @ApiErrorResponses(400, 401, 403, 429, 503)
  async requestCode(@Body() { phone, locale }: CheckoutCodeRequestDto): Promise<null> {
    await this.proofs.sendCode(phone, locale);
    return null;
  }

  @Post('otp/verify')
  @HttpCode(200)
  @AuthRateLimit()
  @ApiOperation({ summary: 'Swap the code for a token that proves the phone' })
  @ApiEnvelopeResponse(PhoneProofDto)
  @ApiErrorResponses(400, 401, 403, 429)
  async verifyCode(@Body() { phone, code }: CheckoutCodeDto): Promise<PhoneProofDto> {
    const { token, expiresAt } = await this.proofs.verifyCode(phone, code);
    return { phoneVerificationToken: token, expiresAt };
  }

  @Post('orders')
  @Idempotent()
  @AuthRateLimit()
  @ApiOperation({
    summary: 'Place the order',
    description:
      'Prices, stock, coupon and fees are checked again; the stock is taken at once. Then the ' +
      'cart is empty and this browser may open the order for 30 days. 403 PHONE_NOT_VERIFIED. ' +
      '409 CART_EMPTY, CART_NOT_ORDERABLE (lines in `details`), TOTAL_CHANGED, ' +
      'COD_NOT_AVAILABLE (reason in `details`) or a COUPON_* code.',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'New for every order' })
  @ApiEnvelopeResponse(PlacedOrderDto, 201)
  @ApiErrorResponses(400, 401, 403, 409, 422, 429, 503)
  async place(
    @Body() body: PlaceOrderDto,
    @OptionalCustomer() customer: AuthenticatedCustomer | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PlacedOrderDto> {
    const placed = await this.checkout.place(this.owner(req, customer), toPlaceOrderInput(body), {
      ip: this.cls.get('ip') ?? null,
      userAgent: this.cls.get('userAgent') ?? null,
    });
    this.orderAccess.grant(req, res, placed.view.order.id);
    if (!customer) this.cartCookie.write(req, res, null);
    return toPlacedOrderDto(placed);
  }

  private owner(req: Request, customer: AuthenticatedCustomer | undefined): CartOwner {
    return { customerId: customer?.id ?? null, guestCartId: this.cartCookie.read(req) };
  }
}
