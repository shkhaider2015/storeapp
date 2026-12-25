import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Permission catalogue, written by the seed from packages/shared. Never edited in the UI. */
@Entity('permissions')
export class PermissionRecord {
  @PrimaryColumn({ type: 'text', primaryKeyConstraintName: 'pk_permissions' })
  code!: string;

  @Column({ name: 'group', type: 'text' })
  group!: string;

  @Column({ type: 'text' })
  description!: string;
}
