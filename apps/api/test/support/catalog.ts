import { AttributeRole, AttributeType, ImagePurpose, ImageStatus } from '@storeapp/shared';
import type { DataSource } from 'typeorm';
import { uuidv7 } from '../../src/core/database/uuid';
import { type ProductDto } from '../../src/modules/catalog/dto/product.dto';
import { type StaffSession } from './staff';

let counter = 0;
export const unique = (prefix: string) => {
  counter += 1;
  return `${prefix}${Date.now().toString(36)}${counter}`;
};

export interface AttributeFixture {
  id: string;
  /** Active value ids, in the order given. */
  values: string[];
}

/** An active attribute with active values, made through the API. */
export async function createAttribute(
  staff: StaffSession,
  type: AttributeType = AttributeType.SELECT,
  codes: string[] = [],
): Promise<AttributeFixture> {
  const res = await staff
    .post('/admin/attributes', {
      code: unique('a_'),
      type,
      nameEn: 'Attribute',
      nameUr: 'خصوصیت',
      isActive: true,
    })
    .expect(201);
  const id = res.body.data.id as string;
  const values: string[] = [];
  for (const code of codes) {
    const value = await staff
      .post(`/admin/attributes/${id}/values`, {
        code,
        labelEn: code,
        labelUr: `${code} اردو`,
        isActive: true,
        ...(type === AttributeType.COLOR_SWATCH && { colorHex: '#1F2A44' }),
      })
      .expect(201);
    values.push(value.body.data.id as string);
  }
  return { id, values };
}

export interface Assignment {
  attributeId: string;
  role: AttributeRole;
  isRequired?: boolean;
}

export async function createCategory(
  staff: StaffSession,
  assignments: Assignment[] = [],
  parentId: string | null = null,
): Promise<string> {
  const res = await staff
    .post('/admin/categories', {
      parentId,
      slug: unique('c-'),
      nameEn: 'Category',
      nameUr: 'زمرہ',
    })
    .expect(201);
  const id = res.body.data.id as string;
  await assignAttributes(staff, id, assignments);
  return id;
}

export async function assignAttributes(
  staff: StaffSession,
  categoryId: string,
  assignments: Assignment[],
  status = 200,
) {
  const { body } = await staff.get(`/admin/categories/${categoryId}`).expect(200);
  return staff
    .put(`/admin/categories/${categoryId}/attributes`, {
      version: body.data.version,
      attributes: assignments.map((a) => ({ isRequired: false, isFilterable: false, ...a })),
    })
    .expect(status);
}

/** A complete product with one variant, no axes. `stock` is its opening stock. */
export async function createSimpleProduct(
  staff: StaffSession,
  categoryId: string,
  { stock = 0, price = 100_000 } = {},
): Promise<ProductDto> {
  const res = await staff
    .post('/admin/products', {
      slug: unique('p-'),
      primaryCategoryId: categoryId,
      nameEn: 'Product',
      nameUr: 'مصنوعہ',
    })
    .expect(201);
  const generated = await staff
    .post(`/admin/products/${res.body.data.id}/variants/generate`, {
      combinations: [{ valueIds: [], price, stock }],
    })
    .expect(201);
  return generated.body.data as ProductDto;
}

/** A product customers can buy, in a published category; one variant without options. */
export async function createPublishedProduct(
  db: DataSource,
  staff: StaffSession,
  options: {
    categoryId?: string;
    stock?: number;
    price?: number;
    compareAtPrice?: number;
    isReturnable?: boolean;
  } = {},
): Promise<{ productId: string; variantId: string; categoryId: string }> {
  const { stock = 10, price = 100_000, compareAtPrice, isReturnable } = options;
  const categoryId = options.categoryId ?? (await createPublishedCategory(staff));
  let product = await createSimpleProduct(staff, categoryId, { stock, price });
  const path = `/admin/products/${product.id}`;
  const variantId = product.variants[0]!.id;
  const step = async (res: PromiseLike<{ body: { data: ProductDto } }>) => {
    product = (await res).body.data;
  };
  await step(
    staff
      .put(`${path}/images`, { version: product.version, imageIds: [await createImage(db)] })
      .expect(200),
  );
  if (isReturnable !== undefined) {
    await step(staff.patch(path, { version: product.version, isReturnable }).expect(200));
  }
  if (compareAtPrice) {
    const { version } = product.variants[0]!;
    await staff.patch(`${path}/variants/${variantId}`, { version, compareAtPrice }).expect(200);
    await step(staff.get(path).expect(200));
  }
  await staff.post(`${path}/publish`, { version: product.version }).expect(200);
  return { productId: product.id, variantId, categoryId };
}

export async function createPublishedCategory(
  staff: StaffSession,
  parentId: string | null = null,
): Promise<string> {
  const id = await createCategory(staff, [], parentId);
  const { body } = await staff.get(`/admin/categories/${id}`).expect(200);
  await staff.post(`/admin/categories/${id}/publish`, { version: body.data.version }).expect(200);
  return id;
}

/** A processed image, without a file behind it. */
export async function createImage(
  db: DataSource,
  { purpose = ImagePurpose.CATALOG, status = ImageStatus.READY } = {} as {
    purpose?: ImagePurpose;
    status?: ImageStatus;
  },
): Promise<string> {
  const id = uuidv7();
  await db.query(
    `INSERT INTO images (id, purpose, original_key, mime, bytes, width, height, status, blur_data_url)
     VALUES ($1, $2, $3, 'image/jpeg', 1000, 800, 800, $4, 'data:image/webp;base64,AA==')`,
    [id, purpose, `originals/${id}.jpg`, status],
  );
  return id;
}

export async function isImageDeleted(db: DataSource, id: string): Promise<boolean> {
  const [row] = (await db.query(`SELECT deleted_at FROM images WHERE id = $1`, [id])) as {
    deleted_at: Date | null;
  }[];
  return row!.deleted_at !== null;
}
