import { Body, Controller, Get, Header, HttpCode, Param, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { normalizeOrderNumber } from '@storeapp/shared';
import type { Request } from 'express';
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
import { CancelOrderDto, CustomerOrderDto, PaymentPageDto } from '../dto/order.dto';
import { OrderAccessCookie } from '../order-access-cookie';
import { toCustomerOrderDto } from '../order.mapper';
import { CustomerOrdersService, type OrderVisitor } from '../services/customer-orders.service';

/**
 * An order, for whoever placed it: the signed-in customer, or the browser with the order's
 * access cookie. For everybody else it does not exist (404).
 */
@ApiTags('store: orders')
@Controller('store/orders/:orderNumber')
@CustomerOrGuest({ expired: 'refuse' })
@ApiSecurity({}) // Guests need nothing but their cookie.
@ApiSecurity({ [CUSTOMER_COOKIE_SCHEME]: [], [CSRF_SCHEME]: [] })
export class StoreOrdersController {
  constructor(
    private readonly orders: CustomerOrdersService,
    private readonly access: OrderAccessCookie,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'The order, with what can be done now' })
  @ApiEnvelopeResponse(CustomerOrderDto)
  @ApiErrorResponses(401, 404, 429)
  async get(
    @Param('orderNumber') orderNumber: string,
    @OptionalCustomer() customer: AuthenticatedCustomer | undefined,
    @Req() req: Request,
  ): Promise<CustomerOrderDto> {
    return toCustomerOrderDto(
      await this.orders.get(this.visitor(req, customer), normalizeOrderNumber(orderNumber)),
    );
  }

  @Post('payments/verify')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Ask the gateway whether the payment arrived',
    description:
      'For the page the gateway sends the customer back to: call it until `lastAttempt` is ' +
      'no longer PENDING. The gateway is asked at most once in a few seconds.',
  })
  @ApiEnvelopeResponse(CustomerOrderDto)
  @ApiErrorResponses(401, 403, 404, 429)
  async verify(
    @Param('orderNumber') orderNumber: string,
    @OptionalCustomer() customer: AuthenticatedCustomer | undefined,
    @Req() req: Request,
  ): Promise<CustomerOrderDto> {
    return toCustomerOrderDto(
      await this.orders.checkPayment(
        this.visitor(req, customer),
        normalizeOrderNumber(orderNumber),
      ),
    );
  }

  @Post('payments')
  @HttpCode(200)
  @AuthRateLimit()
  @ApiOperation({
    summary: 'Try to pay online again',
    description:
      'A new payment page; the one before stops counting. The window does not get longer. 409 ' +
      'ORDER_ALREADY_PAID or PAYMENT_WINDOW_CLOSED, 503 PAYMENT_PROVIDER_FAILED.',
  })
  @ApiEnvelopeResponse(PaymentPageDto)
  @ApiErrorResponses(401, 403, 404, 409, 429, 503)
  async retry(
    @Param('orderNumber') orderNumber: string,
    @OptionalCustomer() customer: AuthenticatedCustomer | undefined,
    @Req() req: Request,
  ): Promise<PaymentPageDto> {
    const visitor = this.visitor(req, customer);
    return {
      redirectUrl: await this.orders.retryPayment(visitor, normalizeOrderNumber(orderNumber)),
    };
  }

  @Post('switch-to-cod')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Pay on delivery instead',
    description:
      'Adds the COD fee (`codTotal` told it before). 409 ORDER_ALREADY_PAID, ' +
      'PAYMENT_WINDOW_CLOSED, COUPON_PAYMENT_METHOD, or COD_NOT_AVAILABLE with the reason in ' +
      '`details`.',
  })
  @ApiEnvelopeResponse(CustomerOrderDto)
  @ApiErrorResponses(401, 403, 404, 409, 429)
  async switchToCod(
    @Param('orderNumber') orderNumber: string,
    @OptionalCustomer() customer: AuthenticatedCustomer | undefined,
    @Req() req: Request,
  ): Promise<CustomerOrderDto> {
    return toCustomerOrderDto(
      await this.orders.switchToCod(this.visitor(req, customer), normalizeOrderNumber(orderNumber)),
    );
  }

  @Post('cancel')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Cancel the order',
    description:
      'Until we confirmed it; then 409 INVALID_STATUS_TRANSITION. Money already paid is ' +
      'refunded by the store.',
  })
  @ApiEnvelopeResponse(CustomerOrderDto)
  @ApiErrorResponses(400, 401, 403, 404, 409, 429)
  async cancel(
    @Param('orderNumber') orderNumber: string,
    @Body() { reason, note }: CancelOrderDto,
    @OptionalCustomer() customer: AuthenticatedCustomer | undefined,
    @Req() req: Request,
  ): Promise<CustomerOrderDto> {
    const visitor = this.visitor(req, customer);
    return toCustomerOrderDto(
      await this.orders.cancel(visitor, normalizeOrderNumber(orderNumber), {
        reasonCode: reason,
        note,
      }),
    );
  }

  private visitor(req: Request, customer: AuthenticatedCustomer | undefined): OrderVisitor {
    return { customerId: customer?.id ?? null, orderIds: this.access.read(req) };
  }
}
