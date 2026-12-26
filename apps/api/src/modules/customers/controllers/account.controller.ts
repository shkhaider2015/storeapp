import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentCustomer, CustomerOnly } from '../../../core/auth/auth.decorators';
import { type AuthenticatedCustomer } from '../../../core/auth/authenticated-customer';
import {
  ApiEnvelopeArrayResponse,
  ApiEnvelopeResponse,
  ApiErrorResponses,
} from '../../../core/swagger/api-responses.decorator';
import { AddressDto, AddressInputDto, toAddressDto } from '../dto/address.dto';
import { CustomerProfileDto, toCustomerProfile, UpdateProfileDto } from '../dto/customer.dto';
import { CustomerAddressesService } from '../services/customer-addresses.service';
import { CustomersService } from '../services/customers.service';

/**
 * The signed-in customer's own profile and addresses. The customer id always comes from the
 * session. Email, phone and password changes are in the auth module.
 */
@ApiTags('account')
@Controller('account')
@CustomerOnly()
export class AccountController {
  constructor(
    private readonly customers: CustomersService,
    private readonly addresses: CustomerAddressesService,
  ) {}

  @Get('profile')
  @ApiOperation({ summary: 'Your profile' })
  @ApiEnvelopeResponse(CustomerProfileDto)
  @ApiErrorResponses(401)
  async profile(@CurrentCustomer() { id }: AuthenticatedCustomer): Promise<CustomerProfileDto> {
    return toCustomerProfile(await this.customers.get(id));
  }

  @Patch('profile')
  @ApiOperation({ summary: 'Change your name or the language of our messages' })
  @ApiEnvelopeResponse(CustomerProfileDto)
  @ApiErrorResponses(400, 401, 403)
  async updateProfile(
    @CurrentCustomer() { id }: AuthenticatedCustomer,
    @Body() body: UpdateProfileDto,
  ): Promise<CustomerProfileDto> {
    return toCustomerProfile(await this.customers.updateProfile(id, body));
  }

  @Get('addresses')
  @ApiOperation({ summary: 'Your addresses, the default first' })
  @ApiEnvelopeArrayResponse(AddressDto)
  @ApiErrorResponses(401)
  async listAddresses(@CurrentCustomer() { id }: AuthenticatedCustomer): Promise<AddressDto[]> {
    return (await this.addresses.list(id)).map(toAddressDto);
  }

  @Post('addresses')
  @ApiOperation({ summary: 'Add an address', description: 'The first one becomes the default.' })
  @ApiEnvelopeResponse(AddressDto, 201)
  @ApiErrorResponses(400, 401, 403, 409)
  async addAddress(
    @CurrentCustomer() { id }: AuthenticatedCustomer,
    @Body() body: AddressInputDto,
  ): Promise<AddressDto> {
    return toAddressDto(await this.addresses.create(id, body));
  }

  @Put('addresses/:id')
  @ApiOperation({
    summary: 'Replace an address',
    description:
      'The default stays the default; to change it, save another address with `isDefault`.',
  })
  @ApiEnvelopeResponse(AddressDto)
  @ApiErrorResponses(400, 401, 403, 404)
  async updateAddress(
    @CurrentCustomer() customer: AuthenticatedCustomer,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: AddressInputDto,
  ): Promise<AddressDto> {
    return toAddressDto(await this.addresses.update(customer.id, id, body));
  }

  @Delete('addresses/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete an address' })
  @ApiErrorResponses(400, 401, 403, 404)
  async removeAddress(
    @CurrentCustomer() customer: AuthenticatedCustomer,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.addresses.remove(customer.id, id);
  }
}
