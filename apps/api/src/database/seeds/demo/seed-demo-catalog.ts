import type { INestApplicationContext } from '@nestjs/common';
import {
  ALL_PERMISSIONS,
  AttributeType,
  AuditActorType,
  ErrorCode,
  ImagePurpose,
  PAISA_PER_RUPEE,
  SystemRole,
  variantCombinations,
} from '@storeapp/shared';
import { ClsService } from 'nestjs-cls';
import { DataSource } from 'typeorm';
import { type AuthenticatedStaff } from '../../../core/auth/authenticated-staff';
import { type RequestContextStore, runWithActor } from '../../../core/context/request-context';
import { DomainError } from '../../../core/http/domain-error';
import { AttributeValue } from '../../../modules/catalog/entities/attribute-value.entity';
import { Attribute } from '../../../modules/catalog/entities/attribute.entity';
import { Category } from '../../../modules/catalog/entities/category.entity';
import { Product } from '../../../modules/catalog/entities/product.entity';
import { AttributesService } from '../../../modules/catalog/services/attributes.service';
import { CategoriesService } from '../../../modules/catalog/services/categories.service';
import { CategoryAttributesService } from '../../../modules/catalog/services/category-attributes.service';
import { ProductAttributesService } from '../../../modules/catalog/services/product-attributes.service';
import { ProductVariantsService } from '../../../modules/catalog/services/product-variants.service';
import { ProductsService } from '../../../modules/catalog/services/products.service';
import { type ProductView } from '../../../modules/catalog/services/product-view';
import { ImagesService } from '../../../modules/media/services/images.service';
import {
  DEMO_ATTRIBUTES,
  DEMO_CATEGORIES,
  DEMO_PRODUCTS,
  type DemoAttribute,
  type DemoProduct,
} from './demo-catalog';
import { demoPicture } from './demo-pictures';
import { seedCoupons, seedZones } from './seed-demo-offers';

export interface DemoSeedResult {
  attributes: boolean;
  categories: boolean;
  products: boolean;
  /** Null: file storage is not configured, so the products have no pictures. */
  pictures: boolean | null;
  zones: boolean;
  coupons: boolean;
}

/** Attribute and value ids by code. */
type AttributeIndex = Map<string, { id: string; type: AttributeType; values: Map<string, string> }>;

/**
 * Adds the demo catalogs, shipping zones and coupons through the same services as the admin
 * panel, so publishing rules, the stock ledger, status history and auditing all apply. Safe
 * to run again: what exists (by code, slug or name) is left as it is.
 */
export async function seedDemoCatalog(app: INestApplicationContext): Promise<DemoSeedResult> {
  const actor = await findSuperAdmin(app.get(DataSource));
  const cls = app.get<ClsService<RequestContextStore>>(ClsService);
  return runWithActor(
    cls,
    { type: AuditActorType.STAFF, id: actor.id, roles: actor.roles },
    async () => {
      const attributes = await seedAttributes(app);
      const categories = await seedCategories(app, attributes.index, actor.id);
      const products = await seedProducts(app, attributes.index, categories.ids, actor);
      return {
        attributes: attributes.added,
        categories: categories.added,
        products: products.added,
        pictures: products.pictures,
        zones: await seedZones(app),
        coupons: await seedCoupons(app, categories.ids, actor.id),
      };
    },
  );
}

async function findSuperAdmin(db: DataSource): Promise<AuthenticatedStaff> {
  const [row] = (await db.query(
    `SELECT u.id FROM staff_users u
       JOIN staff_user_roles ur ON ur.staff_user_id = u.id
       JOIN roles r ON r.id = ur.role_id
      WHERE r.code = $1 AND u.status = 'ACTIVE'
      ORDER BY u.created_at LIMIT 1`,
    [SystemRole.SUPER_ADMIN],
  )) as { id: string }[];
  if (!row) {
    throw new Error('No active SUPER_ADMIN: set SEED_SUPERADMIN_* and run `pnpm db:seed` first.');
  }
  return {
    id: row.id,
    sessionId: 'demo-seed',
    roles: [SystemRole.SUPER_ADMIN],
    permissions: [...ALL_PERMISSIONS],
    passwordChangeRequired: false,
  };
}

async function seedAttributes(
  app: INestApplicationContext,
): Promise<{ index: AttributeIndex; added: boolean }> {
  const service = app.get(AttributesService);
  const { manager } = app.get(DataSource);
  const index: AttributeIndex = new Map();
  let added = false;
  for (const [sortOrder, demo] of DEMO_ATTRIBUTES.entries()) {
    let attribute: Attribute | null = await manager.findOneBy(Attribute, { code: demo.code });
    if (!attribute) {
      attribute = await service.create({
        code: demo.code,
        type: demo.type,
        nameEn: demo.name.en,
        nameUr: demo.name.ur,
        unit: demo.unit,
        filterDisplay: demo.filterDisplay,
        sortOrder,
        isActive: true,
      });
      await createValues(service, attribute.id, demo);
      added = true;
    }
    const values = await manager.findBy(AttributeValue, { attributeId: attribute.id });
    index.set(demo.code, {
      id: attribute.id,
      type: attribute.type,
      values: new Map(values.map((v) => [v.code, v.id])),
    });
  }
  return { index, added };
}

async function createValues(
  service: AttributesService,
  attributeId: string,
  demo: DemoAttribute,
): Promise<void> {
  for (const value of demo.values) {
    await service.createValue(
      attributeId,
      value.number === undefined
        ? {
            code: value.code,
            labelEn: value.label!.en,
            labelUr: value.label!.ur,
            colorHex: value.colorHex,
            isActive: true,
          }
        : { numericValue: value.number, isActive: true },
    );
  }
}

async function seedCategories(
  app: INestApplicationContext,
  attributes: AttributeIndex,
  actorId: string,
): Promise<{ ids: Map<string, string>; added: boolean }> {
  const service = app.get(CategoriesService);
  const assignments = app.get(CategoryAttributesService);
  const { manager } = app.get(DataSource);
  const ids = new Map<string, string>();
  let added = false;
  for (const demo of DEMO_CATEGORIES) {
    const existing = await manager.findOneBy(Category, { slug: demo.slug });
    if (existing) {
      ids.set(demo.slug, existing.id);
      continue;
    }
    const { id } = await service.create({
      parentId: demo.parent && ids.get(demo.parent)!,
      slug: demo.slug,
      nameEn: demo.name.en,
      nameUr: demo.name.ur,
    });
    ids.set(demo.slug, id);
    let { version } = await service.get(id);
    if (demo.attributes) {
      const view = await assignments.replace(
        id,
        version,
        demo.attributes.map(({ code, ...flags }) => ({
          attributeId: attributes.get(code)!.id,
          ...flags,
        })),
      );
      version = view.version;
    }
    await service.publish(id, version, actorId);
    added = true;
  }
  return { ids, added };
}

async function seedProducts(
  app: INestApplicationContext,
  attributes: AttributeIndex,
  categories: Map<string, string>,
  actor: AuthenticatedStaff,
): Promise<{ added: boolean; pictures: boolean | null }> {
  const products = app.get(ProductsService);
  const { manager } = app.get(DataSource);
  let added = false;
  let pictures: boolean | null = false;
  for (const demo of DEMO_PRODUCTS) {
    if (await manager.existsBy(Product, { slug: demo.slug })) continue;
    let product = await products.create(
      {
        slug: demo.slug,
        primaryCategoryId: categories.get(demo.category)!,
        nameEn: demo.name.en,
        nameUr: demo.name.ur,
        shortDescriptionEn: demo.short.en,
        shortDescriptionUr: demo.short.ur,
        descriptionEn: demo.description.en,
        descriptionUr: demo.description.ur,
        isFeatured: demo.isFeatured ?? false,
      },
      actor.id,
    );
    product = await addSpecifications(app, product, demo, attributes, actor.id);
    product = await addVariants(app, product, demo, attributes, actor);
    if (pictures !== null) {
      const withPictures = await addPictures(app, product, demo, actor);
      pictures = withPictures !== null;
      product = withPictures ?? product;
    }
    await products.publish(product.id, product.version, actor.id);
    added = true;
  }
  return { added, pictures };
}

function addSpecifications(
  app: INestApplicationContext,
  product: ProductView,
  demo: DemoProduct,
  attributes: AttributeIndex,
  actorId: string,
): Promise<ProductView> {
  const inputs = Object.entries(demo.specifications).map(([code, given]) => {
    const attribute = attributes.get(code)!;
    if (typeof given === 'object' && 'en' in given) {
      return { attributeId: attribute.id, textEn: given.en, textUr: given.ur };
    }
    const codes = typeof given === 'string' ? [given] : given;
    return { attributeId: attribute.id, valueIds: codes.map((c) => valueId(attributes, code, c)) };
  });
  return app
    .get(ProductAttributesService)
    .setSpecifications(product.id, product.version, inputs, actorId);
}

async function addVariants(
  app: INestApplicationContext,
  product: ProductView,
  demo: DemoProduct,
  attributes: AttributeIndex,
  actor: AuthenticatedStaff,
): Promise<ProductView> {
  const axes = Object.entries(demo.axes);
  const withAxes = await app.get(ProductAttributesService).setAxes(
    product.id,
    product.version,
    axes.map(([code]) => attributes.get(code)!.id),
    actor.id,
  );
  // Codes stand in for ids here: prices are listed by the code of the last axis.
  const rows = variantCombinations(
    axes.map(([attributeId, valueIds]) => ({ attributeId, valueIds })),
  );
  const combinations = rows.map((row, index) => {
    const price = typeof demo.price === 'number' ? demo.price : demo.price[row.at(-1)!.valueId]!;
    const compareAt = demo.compareAt && demo.compareAt > price ? demo.compareAt : null;
    // One old price for several sizes would overstate the discount on the cheaper ones.
    const discounted = typeof demo.price === 'number' || index === rows.length - 1;
    return {
      valueIds: row.map((v) => valueId(attributes, v.attributeId, v.valueId)),
      price: price * PAISA_PER_RUPEE,
      compareAtPrice: compareAt && discounted ? compareAt * PAISA_PER_RUPEE : null,
      weightGrams: demo.weightGrams,
      stock: demo.stock[index % demo.stock.length]!,
    };
  });
  return app.get(ProductVariantsService).generate(withAxes.id, combinations, actor);
}

/** One picture per colour, shown by its variants. Null when storage is not configured. */
async function addPictures(
  app: INestApplicationContext,
  product: ProductView,
  demo: DemoProduct,
  actor: AuthenticatedStaff,
): Promise<ProductView | null> {
  const colours = new Map(
    product.variants.flatMap((variant) =>
      variant.values.filter((v) => v.colorHex).map((v) => [v.valueId, { value: v, variant }]),
    ),
  );
  const looks = colours.size
    ? [...colours.values()].map(({ value, variant }) => ({
        fill: value.colorHex!,
        labelEn: value.labelEn,
        labelUr: value.labelUr,
        valueId: value.valueId,
        variantId: variant.id,
      }))
    : [{ fill: demo.tint!, labelEn: null, labelUr: null, valueId: null, variantId: null }];

  const images: string[] = [];
  for (const look of looks) {
    try {
      const { id } = await app.get(ImagesService).upload(
        {
          file: await demoPicture(demo.shape, look.fill),
          purpose: ImagePurpose.CATALOG,
          altEn: [demo.name.en, look.labelEn].filter(Boolean).join(', '),
          altUr: [demo.name.ur, look.labelUr].filter(Boolean).join('، '),
        },
        actor,
      );
      images.push(id);
    } catch (err) {
      if (err instanceof DomainError && err.code === ErrorCode.NOT_CONFIGURED) return null;
      throw err;
    }
  }
  let current = await app
    .get(ProductsService)
    .setImages(product.id, product.version, images, actor.id);
  for (const [index, { valueId: sameValueId, variantId }] of looks.entries()) {
    if (!sameValueId) continue;
    const { id, version } = current.variants.find((v) => v.id === variantId)!;
    current = await app
      .get(ProductVariantsService)
      .setImages(product.id, { id, version }, [images[index]!], sameValueId, actor.id);
  }
  return current;
}

function valueId(attributes: AttributeIndex, code: string, value: string): string {
  const id = attributes.get(code)?.values.get(value);
  if (!id) {
    throw new Error(
      `The attribute "${code}" exists without the value "${value}", which the demo needs.`,
    );
  }
  return id;
}
