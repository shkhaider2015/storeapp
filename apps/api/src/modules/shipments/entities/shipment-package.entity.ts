import { Check, Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Shipment } from './shipment.entity';

/** One parcel of a shipment, as weighed and measured by the packer. */
@Entity('shipment_packages')
@Check(
  'ck_shipment_packages_size',
  `"package_no" >= 1 AND "weight_grams" > 0 AND "length_cm" > 0 AND "width_cm" > 0 AND "height_cm" > 0`,
)
export class ShipmentPackage {
  @PrimaryColumn({
    name: 'shipment_id',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_shipment_packages',
  })
  shipmentId!: string;

  @ManyToOne(() => Shipment, (shipment) => shipment.packages, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'shipment_id', foreignKeyConstraintName: 'fk_shipment_packages_shipment' })
  shipment?: Shipment;

  @PrimaryColumn({
    name: 'package_no',
    type: 'smallint',
    primaryKeyConstraintName: 'pk_shipment_packages',
  })
  packageNo!: number;

  @Column({ name: 'weight_grams', type: 'integer' })
  weightGrams!: number;

  @Column({ name: 'length_cm', type: 'integer' })
  lengthCm!: number;

  @Column({ name: 'width_cm', type: 'integer' })
  widthCm!: number;

  @Column({ name: 'height_cm', type: 'integer' })
  heightCm!: number;
}
