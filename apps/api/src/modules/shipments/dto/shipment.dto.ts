import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CourierCode, FulfillmentLimits, OrderStatus, ShipmentStatus } from '@storeapp/shared';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsUUID } from 'class-validator';
import { IntField, MayBeOmitted, TextField } from '../../../core/http/fields';
import { PageQueryDto } from '../../../core/http/page-query.dto';
import { type Shipment } from '../entities/shipment.entity';
import { type ShipmentView } from '../services/shipment-query.service';

// ---------------------------------------------------------------- requests

export class ShipmentQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: ShipmentStatus, enumName: 'ShipmentStatus' })
  @IsOptional()
  @IsIn(Object.values(ShipmentStatus))
  status?: ShipmentStatus;

  @ApiPropertyOptional({ description: 'Only bookings that failed and wait for a decision' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  bookingFailed?: boolean;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  courierId?: string;
}

export class PackageDto {
  @IntField({ min: 1, max: FulfillmentLimits.PACKAGE_WEIGHT_GRAMS_MAX })
  weightGrams!: number;

  @IntField({ min: 1, max: FulfillmentLimits.PACKAGE_SIDE_CM_MAX })
  lengthCm!: number;

  @IntField({ min: 1, max: FulfillmentLimits.PACKAGE_SIDE_CM_MAX })
  widthCm!: number;

  @IntField({ min: 1, max: FulfillmentLimits.PACKAGE_SIDE_CM_MAX })
  heightCm!: number;
}

export class RetryBookingDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Books with another courier' })
  @MayBeOmitted()
  @IsUUID()
  courierId?: string;
}

export class CancelShipmentDto {
  @TextField(FulfillmentLimits.NOTE_MAX)
  note!: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'The next booking is with this courier' })
  @MayBeOmitted()
  @IsUUID()
  courierId?: string;
}

// ---------------------------------------------------------------- responses

export class ShipmentCourierDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: CourierCode, enumName: 'CourierCode' }) code!: CourierCode;
  @ApiProperty() name!: string;
}

export class ShipmentSummaryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: ShipmentStatus, enumName: 'ShipmentStatus' }) status!: ShipmentStatus;
  @ApiProperty({ format: 'uuid' }) orderId!: string;
  @ApiProperty() orderNumber!: string;
  @ApiProperty({ enum: OrderStatus, enumName: 'OrderStatus' }) orderStatus!: OrderStatus;
  @ApiProperty() cityEn!: string;
  @ApiProperty() cityUr!: string;
  @ApiProperty({ type: ShipmentCourierDto }) courier!: ShipmentCourierDto;
  @ApiProperty({ type: String, nullable: true }) trackingNumber!: string | null;
  @ApiProperty({ type: String, nullable: true, description: "The courier's public page" })
  trackingUrl!: string | null;
  @ApiProperty({ type: 'integer', description: 'Paisa the courier collects' }) codAmount!: number;
  @ApiProperty({ type: 'integer' }) bookingAttempts!: number;
  @ApiProperty({ type: String, nullable: true, description: 'What the courier answered' })
  lastBookingError!: string | null;
  @ApiProperty({ description: 'Its label can be printed' }) hasLabel!: boolean;
  @ApiProperty({ type: String, nullable: true }) lastLabelError!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Packer' }) bookedBy!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) bookedAt!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) cancelledAt!: string | null;
  @ApiProperty({ type: String, nullable: true }) cancelReason!: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}

export class ShipmentPackageDto {
  @ApiProperty({ type: 'integer' }) packageNo!: number;
  @ApiProperty({ type: 'integer' }) weightGrams!: number;
  @ApiProperty({ type: 'integer' }) lengthCm!: number;
  @ApiProperty({ type: 'integer' }) widthCm!: number;
  @ApiProperty({ type: 'integer' }) heightCm!: number;
}

export class ShipmentDto extends ShipmentSummaryDto {
  @ApiProperty({ type: [ShipmentPackageDto] }) packages!: ShipmentPackageDto[];
}

/** With its order and courier loaded. */
export function toShipmentSummaryDto(shipment: Shipment): ShipmentSummaryDto {
  const order = shipment.order!;
  const courier = shipment.courier!;
  return {
    id: shipment.id,
    status: shipment.status,
    orderId: order.id,
    orderNumber: order.orderNumber,
    orderStatus: order.status,
    cityEn: order.shipCityNameEn,
    cityUr: order.shipCityNameUr,
    courier: { id: courier.id, code: courier.code, name: courier.name },
    trackingNumber: shipment.trackingNumber,
    trackingUrl:
      shipment.trackingNumber && courier.trackingUrlTemplate
        ? courier.trackingUrlTemplate.replace(
            '{trackingNumber}',
            encodeURIComponent(shipment.trackingNumber),
          )
        : null,
    codAmount: shipment.codAmount,
    bookingAttempts: shipment.bookingAttempts,
    lastBookingError: shipment.lastBookingError,
    hasLabel: shipment.labelFileKey !== null && shipment.status !== ShipmentStatus.CANCELLED,
    lastLabelError: shipment.lastLabelError,
    bookedBy: shipment.booker?.fullName ?? null,
    bookedAt: shipment.bookedAt?.toISOString() ?? null,
    cancelledAt: shipment.cancelledAt?.toISOString() ?? null,
    cancelReason: shipment.cancelReason,
    createdAt: shipment.createdAt.toISOString(),
  };
}

export function toShipmentDto({ shipment, packages }: ShipmentView): ShipmentDto {
  return {
    ...toShipmentSummaryDto(shipment),
    packages: packages.map(({ packageNo, weightGrams, lengthCm, widthCm, heightCm }) => ({
      packageNo,
      weightGrams,
      lengthCm,
      widthCm,
      heightCm,
    })),
  };
}
