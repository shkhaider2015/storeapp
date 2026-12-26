import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { normalizeOrderNumber } from '@storeapp/shared';
import { CurrentCustomer, CustomerOnly } from '../../../core/auth/auth.decorators';
import { type AuthenticatedCustomer } from '../../../core/auth/authenticated-customer';
import { PageQueryDto } from '../../../core/http/page-query.dto';
import { Paginated } from '../../../core/http/paginated';
import {
  ApiEnvelopeResponse,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from '../../../core/swagger/api-responses.decorator';
import { CustomerOrderDto, OrderSummaryDto } from '../dto/order.dto';
import { toCustomerOrderDto, toOrderSummaryDto } from '../order.mapper';
import { CustomerOrdersService } from '../services/customer-orders.service';
import { OrderQueryService } from '../services/order-query.service';

/** The signed-in customer's orders; the actions are under `/store/orders`. */
@ApiTags('account')
@Controller('account/orders')
@CustomerOnly()
export class AccountOrdersController {
  constructor(
    private readonly queries: OrderQueryService,
    private readonly orders: CustomerOrdersService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Your orders, the newest first' })
  @ApiPaginatedResponse(OrderSummaryDto)
  @ApiErrorResponses(400, 401)
  async list(
    @CurrentCustomer() { id }: AuthenticatedCustomer,
    @Query() query: PageQueryDto,
  ): Promise<Paginated<OrderSummaryDto>> {
    const { items, meta } = await this.queries.listOf(id, query);
    return new Paginated(items.map(toOrderSummaryDto), meta);
  }

  @Get(':orderNumber')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'One of your orders' })
  @ApiEnvelopeResponse(CustomerOrderDto)
  @ApiErrorResponses(401, 404)
  async get(
    @CurrentCustomer() { id }: AuthenticatedCustomer,
    @Param('orderNumber') orderNumber: string,
  ): Promise<CustomerOrderDto> {
    const visitor = { customerId: id, orderIds: [] };
    return toCustomerOrderDto(await this.orders.get(visitor, normalizeOrderNumber(orderNumber)));
  }
}
