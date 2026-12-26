import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { FulfillmentTaskStatus, Permission, ShipmentStatus } from '@storeapp/shared';
import { DataSource, type SelectQueryBuilder } from 'typeorm';
import { type AuthenticatedStaff } from '../../../core/auth/authenticated-staff';
import { DomainError } from '../../../core/http/domain-error';
import { Paginated } from '../../../core/http/paginated';
import { STORAGE_SERVICE, type StorageService } from '../../storage/storage-service.interface';
import { ShipmentPackage } from '../entities/shipment-package.entity';
import { Shipment } from '../entities/shipment.entity';

export interface ShipmentQuery {
  page: number;
  pageSize: number;
  status?: ShipmentStatus;
  bookingFailed?: boolean;
  courierId?: string;
}

export interface ShipmentView {
  /** With its order, courier and packer. */
  shipment: Shipment;
  packages: ShipmentPackage[];
}

export interface LabelFile {
  body: Buffer;
  format: string;
  trackingNumber: string;
}

/** Shipments as staff see them (`shipments.view`). Packers see those they work with only. */
@Injectable()
export class ShipmentQueryService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Inject(STORAGE_SERVICE) private readonly storage: StorageService,
  ) {}

  /** The newest first. */
  async list(query: ShipmentQuery, staff: AuthenticatedStaff): Promise<Paginated<Shipment>> {
    const { page, pageSize } = query;
    const found = this.visibleTo(staff)
      .orderBy('s.created_at', 'DESC')
      .addOrderBy('s.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize);
    if (query.status) found.andWhere('s.status = :status', query);
    if (query.bookingFailed) {
      found.andWhere('s.status = :failed', { failed: ShipmentStatus.BOOKING_FAILED });
    }
    if (query.courierId) found.andWhere('s.courier_id = :courierId', query);
    const [items, total] = await found.getManyAndCount();
    return new Paginated(items, { page, pageSize, total });
  }

  async get(id: string, staff: AuthenticatedStaff): Promise<ShipmentView> {
    if (!(await this.visibleTo(staff).andWhere('s.id = :id', { id }).getExists())) {
      throw DomainError.notFound('Shipment not found');
    }
    return this.view(id);
  }

  async view(id: string): Promise<ShipmentView> {
    const { manager } = this.dataSource;
    const shipment = await manager.findOneOrFail(Shipment, {
      where: { id },
      relations: { order: true, courier: true, booker: true },
    });
    const packages = await manager.find(ShipmentPackage, {
      where: { shipmentId: id },
      order: { packageNo: 'ASC' },
    });
    return { shipment, packages };
  }

  /** Straight from the private bucket: labels show an address, so they get no link of their own. */
  async label(id: string, staff: AuthenticatedStaff): Promise<LabelFile> {
    const { shipment } = await this.get(id, staff);
    const { labelFileKey, labelFormat, trackingNumber, status } = shipment;
    if (!labelFileKey || !trackingNumber || status === ShipmentStatus.CANCELLED) {
      throw DomainError.notFound('There is no label for this shipment');
    }
    return {
      body: await this.storage.get('private', labelFileKey),
      format: labelFormat ?? 'PDF',
      trackingNumber,
    };
  }

  private visibleTo(staff: AuthenticatedStaff): SelectQueryBuilder<Shipment> {
    const shipments = this.dataSource.manager
      .createQueryBuilder(Shipment, 's')
      .leftJoinAndSelect('s.order', 'o')
      .leftJoinAndSelect('s.courier', 'courier')
      .leftJoinAndSelect('s.booker', 'booker')
      .where('TRUE');
    if (staff.permissions.includes(Permission.SHIPMENTS_MANAGE)) return shipments;
    return shipments.andWhere(
      `(s.booked_by = :me OR EXISTS (
         SELECT 1 FROM fulfillment_tasks t
          WHERE t.order_id = s.order_id AND t.assigned_to = :me AND t.stage = 'PACK'
            AND t.status = :claimed))`,
      { me: staff.id, claimed: FulfillmentTaskStatus.CLAIMED },
    );
  }
}
