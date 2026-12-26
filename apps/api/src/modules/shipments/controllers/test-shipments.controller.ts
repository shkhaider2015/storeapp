import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { InjectDataSource } from '@nestjs/typeorm';
import { CourierCode, ShipmentStatus } from '@storeapp/shared';
import { IsBoolean, IsOptional, IsString } from 'class-validator';
import { DataSource, IsNull } from 'typeorm';
import { Public } from '../../../core/auth/auth.decorators';
import {
  COURIER_PROVIDERS,
  type CourierProviders,
} from '../../couriers/providers/courier-provider.interface';
import { type MockCourierProvider } from '../../couriers/providers/mock/mock-courier.provider';
import { Shipment } from '../entities/shipment.entity';
import { CourierBookingService } from '../services/courier-booking.service';

class TestBookingRunDto {
  /** The mock courier refuses with these words; without them it accepts. */
  @IsOptional()
  @IsString()
  rejects?: string;

  @IsOptional()
  @IsBoolean()
  unreachable?: boolean;
}

/**
 * Does the worker's part of a booking for the browser tests, which run no worker: books
 * what waits and fetches the labels. Registered only with NODE_ENV=test.
 */
@ApiExcludeController()
@Controller('test/shipments')
export class TestShipmentsController {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Inject(COURIER_PROVIDERS) private readonly couriers: CourierProviders,
    private readonly booking: CourierBookingService,
  ) {}

  @Post('run')
  @HttpCode(200)
  @Public()
  async run(@Body() { rejects, unreachable }: TestBookingRunDto): Promise<{ booked: number }> {
    const courier = this.couriers.get(CourierCode.MOCK) as MockCourierProvider;
    const { manager } = this.dataSource;
    courier.rejects = rejects ?? null;
    courier.unreachable = unreachable ?? false;
    try {
      const waiting = await manager.findBy(Shipment, { status: ShipmentStatus.PENDING_BOOKING });
      for (const { id } of waiting) await this.booking.book(id);
      const booked = await manager.findBy(Shipment, {
        status: ShipmentStatus.BOOKED,
        labelFileKey: IsNull(),
      });
      for (const { id, labelRevision } of booked) await this.booking.fetchLabel(id, labelRevision);
      return { booked: booked.length };
    } finally {
      courier.rejects = null;
      courier.unreachable = false;
    }
  }
}
