import type { EntityManager } from 'typeorm';

/**
 * Every column that points at `images`. An image none of them uses is deleted, so a new
 * foreign key MUST be listed here; test/media.e2e-spec.ts compares this with the database.
 */
export const IMAGE_REFERENCES = [
  { table: 'categories', column: 'image_id' },
  { table: 'product_images', column: 'image_id' },
  { table: 'variant_images', column: 'image_id' },
  { table: 'order_items', column: 'image_id' },
  { table: 'store_settings', column: 'logo_image_id' },
  { table: 'store_settings', column: 'logo_dark_image_id' },
  { table: 'store_settings', column: 'favicon_image_id' },
] as const;

/** SQL condition: the image with this id expression is used nowhere. */
export function unreferencedSql(idExpression: string): string {
  return IMAGE_REFERENCES.map(
    ({ table, column }) =>
      `NOT EXISTS (SELECT 1 FROM "${table}" r WHERE r."${column}" = ${idExpression})`,
  ).join(' AND ');
}

export async function isReferenced(manager: EntityManager, imageId: string): Promise<boolean> {
  const [row] = (await manager.query(`SELECT ${unreferencedSql('$1::uuid')} AS free`, [
    imageId,
  ])) as [{ free: boolean }];
  return !row.free;
}
