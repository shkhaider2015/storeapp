import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  ActorType,
  type AxisSelection,
  combinationCount,
  combinationKey,
  ErrorCode,
  hasAnyPermission,
  InventoryMovementType,
  Permission,
  ProductLimits,
  StatusEntityType,
  suggestSku,
  variantCombinations,
  variantMachine,
  VariantStatus,
} from '@storeapp/shared';
import { DataSource, type EntityManager, In } from 'typeorm';
import { type AuthenticatedStaff } from '../../../core/auth/authenticated-staff';
import { likeTerm } from '../../../core/database/like';
import { uuidv7 } from '../../../core/database/uuid';
import { DomainError } from '../../../core/http/domain-error';
import { StateMachineService } from '../../../core/state-machine/state-machine.service';
import { type Tx } from '../../../core/state-machine/transaction.service';
import { InventoryService } from '../../inventory/services/inventory.service';
import { AttributeValue } from '../entities/attribute-value.entity';
import { ProductImage } from '../entities/product-image.entity';
import { ProductVariantAxis } from '../entities/product-variant-axis.entity';
import { ProductVariant } from '../entities/product-variant.entity';
import { Product } from '../entities/product.entity';
import { VariantAttributeValue } from '../entities/variant-attribute-value.entity';
import { VariantImage } from '../entities/variant-image.entity';
import { assignDefined, takenField, versionConflict } from './catalog-rules';
import { productNotFound, ProductRecordsService } from './product-records.service';
import { type ProductView, type VariantValueView } from './product-view';

export interface CombinationPreview {
  values: VariantValueView[];
  /** Free at the time of asking. */
  sku: string;
  /** The variant that already has this combination. */
  existingVariantId: string | null;
}

export interface NewVariantInput {
  /** One value per axis, in any order; empty for a product without axes. */
  valueIds: string[];
  /** Left out: made from the slug and the values. */
  sku?: string;
  barcode?: string | null;
  price: number;
  compareAtPrice?: number | null;
  weightGrams?: number | null;
  /** Opening stock; needs `inventory.adjust`. */
  stock?: number;
}

/** What a variant and a bulk edit can change. */
export interface VariantChanges {
  price?: number;
  compareAtPrice?: number | null;
  weightGrams?: number | null;
  lowStockThreshold?: number | null;
  status?: VariantStatus;
}

export type UpdateVariantInput = VariantChanges & {
  version: number;
  sku?: string;
  barcode?: string | null;
};

export interface VariantRef {
  id: string;
  version: number;
}

/**
 * Variants of a product. Each is one combination of the product's axes; combinations are
 * made in bulk from the chosen values, then edited or disabled one by one.
 */
@Injectable()
export class ProductVariantsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly records: ProductRecordsService,
    private readonly stateMachine: StateMachineService,
    private readonly inventory: InventoryService,
  ) {}

  /** Every combination of the chosen values, and which of them exist already. Saves nothing. */
  async preview(productId: string, selections: AxisSelection[]): Promise<CombinationPreview[]> {
    const { manager } = this.dataSource;
    const product = await manager.findOneBy(Product, { id: productId });
    if (!product) throw productNotFound();
    const axes = await this.axes(manager, productId);
    const chosen = new Map(selections.map((s) => [s.attributeId, s.valueIds]));
    if (chosen.size !== axes.length || axes.some((id) => !chosen.get(id)?.length)) {
      throw DomainError.invalidField(
        'selections',
        'everyAxis',
        'Choose at least one value for each variant attribute',
      );
    }
    const ordered = axes.map((attributeId) => ({
      attributeId,
      valueIds: chosen.get(attributeId)!,
    }));
    if (combinationCount(ordered) > ProductLimits.VARIANTS_MAX) throw tooManyVariants('selections');
    const values = await this.usableValues(
      manager,
      axes,
      ordered.flatMap((s) => s.valueIds),
    );
    for (const { attributeId, valueIds } of ordered) {
      if (valueIds.some((id) => values.get(id)?.attributeId !== attributeId)) {
        throw DomainError.invalidField('selections', 'exists', 'Choose active values only');
      }
    }
    const existing = new Map(
      (await this.records.variants(manager, productId)).map((v) => [v.combinationKey, v]),
    );
    const rows = variantCombinations(ordered).map((row) => row.map((v) => values.get(v.valueId)!));
    const skus = await this.freeSkus(
      manager,
      rows.map((row) => suggestedSku(product.slug, row)),
    );
    return rows.map((row, index) => {
      const variant = existing.get(combinationKey(row.map((v) => v.id)));
      return {
        values: row.map(toValueView),
        sku: variant?.sku ?? skus[index]!,
        existingVariantId: variant?.id ?? null,
      };
    });
  }

  /** Creates the given combinations, all or none. */
  generate(
    productId: string,
    inputs: NewVariantInput[],
    actor: AuthenticatedStaff,
  ): Promise<ProductView> {
    if (
      inputs.some((input) => input.stock) &&
      !hasAnyPermission(actor.permissions, [Permission.INVENTORY_ADJUST])
    ) {
      throw new DomainError(
        ErrorCode.FORBIDDEN,
        'You do not have permission to set stock',
        HttpStatus.FORBIDDEN,
      );
    }
    return this.records.edit(
      productId,
      { actorId: actor.id },
      async ({ manager, product, variants }) => {
        if (variants.length + inputs.length > ProductLimits.VARIANTS_MAX) {
          throw tooManyVariants('combinations');
        }
        const axes = await this.axes(manager, productId);
        const values = await this.usableValues(
          manager,
          axes,
          inputs.flatMap((i) => i.valueIds),
        );
        const keys = new Set(variants.map((v) => v.combinationKey));
        const rows = inputs.map((input, index) => {
          const field = `combinations.${index}`;
          const row = axes.map((attributeId) =>
            input.valueIds.map((id) => values.get(id)).find((v) => v?.attributeId === attributeId),
          );
          if (input.valueIds.length !== axes.length || row.some((v) => !v)) {
            throw DomainError.invalidField(
              `${field}.valueIds`,
              'everyAxis',
              'Give one active value for each variant attribute',
            );
          }
          const key = combinationKey(input.valueIds);
          if (keys.has(key)) {
            throw takenField(`${field}.valueIds`, 'The product already has this combination');
          }
          keys.add(key);
          assertPrices(input.price, input.compareAtPrice ?? null, `${field}.`);
          return { input, key, values: row as AttributeValue[] };
        });

        await this.assertCodesFree(manager, inputs, 'combinations');
        const suggested = await this.freeSkus(
          manager,
          rows.map(({ values: row }) => suggestedSku(product.slug, row)),
          inputs.flatMap((input) => input.sku ?? []),
        );
        let position = (variants.at(-1)?.position ?? -1) + 1;
        const created: { id: string; stock: number }[] = [];
        for (const [index, { input, key, values: row }] of rows.entries()) {
          const id = uuidv7();
          await manager.save(
            manager.create(ProductVariant, {
              id,
              productId,
              sku: input.sku ?? suggested[index]!,
              barcode: input.barcode ?? null,
              combinationKey: key,
              price: input.price,
              compareAtPrice: input.compareAtPrice ?? null,
              weightGrams: input.weightGrams ?? null,
              lowStockThreshold: null,
              status: VariantStatus.ACTIVE,
              position,
            }),
          );
          position += 1;
          if (row.length) {
            await manager.save(
              row.map((value) =>
                manager.create(VariantAttributeValue, {
                  variantId: id,
                  attributeId: value.attributeId,
                  attributeValueId: value.id,
                }),
              ),
            );
          }
          created.push({ id, stock: input.stock ?? 0 });
        }
        await this.inventory.change(
          manager,
          created.map(({ id, stock }) => ({ variantId: id, delta: stock })),
          {
            type: InventoryMovementType.INITIAL,
            actor: { type: ActorType.STAFF, id: actor.id },
          },
        );
      },
    );
  }

  update(
    productId: string,
    variantId: string,
    { version, sku, barcode, ...changes }: UpdateVariantInput,
    actorId: string,
  ): Promise<ProductView> {
    return this.records.edit(productId, { actorId }, async ({ tx, manager, variants }) => {
      const variant = pick(variants, { id: variantId, version });
      const codes = {
        ...(sku !== undefined && sku !== variant.sku && { sku }),
        ...(barcode && barcode !== variant.barcode && { barcode }),
      };
      await this.assertCodesFree(manager, [codes], null);
      assignDefined<ProductVariant>(variant, { sku, barcode });
      await this.apply(tx, variant, changes, actorId);
    });
  }

  /** The same change for several variants, all or none. */
  updateMany(
    productId: string,
    refs: VariantRef[],
    changes: VariantChanges,
    actorId: string,
  ): Promise<ProductView> {
    return this.records.edit(productId, { actorId }, async ({ tx, variants }) => {
      for (const ref of refs) await this.apply(tx, pick(variants, ref), changes, actorId);
    });
  }

  /** Soft delete; its combination can be made again. Disabling is the reversible way. */
  remove(
    productId: string,
    variantId: string,
    version: number,
    actorId: string,
  ): Promise<ProductView> {
    return this.records.edit(productId, { actorId }, async ({ manager, variants }) => {
      const variant = pick(variants, { id: variantId, version });
      if (variant.stock > 0) {
        throw DomainError.conflict(
          ErrorCode.VARIANT_HAS_STOCK,
          'Bring the stock to zero before deleting the variant',
        );
      }
      const images = await manager.findBy(VariantImage, { variantId });
      if (images.length) await manager.remove(images);
      await manager.softRemove(variant);
    });
  }

  /**
   * The gallery images that show this variant. With `sameValueId` every variant that has
   * this value gets them too: "all Red ones".
   */
  setImages(
    productId: string,
    ref: VariantRef,
    imageIds: string[],
    sameValueId: string | undefined,
    actorId: string,
  ): Promise<ProductView> {
    return this.records.edit(productId, { actorId }, async ({ manager, variants }) => {
      const variant = pick(variants, ref);
      const gallery = new Set(
        (await manager.findBy(ProductImage, { productId })).map((row) => row.imageId),
      );
      const unknown = imageIds.findIndex((id) => !gallery.has(id));
      if (unknown >= 0) {
        throw DomainError.invalidField(
          `imageIds.${unknown}`,
          'inGallery',
          'Add the image to the product first',
        );
      }
      const targets = [variant];
      if (sameValueId) {
        const matches = await manager.findBy(VariantAttributeValue, {
          variantId: In(variants.map((v) => v.id)),
          attributeValueId: sameValueId,
        });
        const ids = new Set(matches.map((m) => m.variantId));
        if (!ids.has(variant.id)) {
          throw DomainError.invalidField('sameValueId', 'exists', 'The variant lacks this value');
        }
        targets.push(...variants.filter((v) => v.id !== variant.id && ids.has(v.id)));
      }
      for (const { id } of targets) await replaceImages(manager, id, imageIds);
      // Images are separate rows: bump the versions so stale edits conflict.
      await manager.query(
        `UPDATE product_variants SET version = version + 1, updated_at = now()
          WHERE id = ANY($1::uuid[])`,
        [targets.map((v) => v.id)],
      );
    });
  }

  private async apply(
    tx: Tx,
    variant: ProductVariant,
    { status, ...changes }: VariantChanges,
    actorId: string,
  ): Promise<void> {
    assignDefined<ProductVariant>(variant, changes);
    assertPrices(variant.price, variant.compareAtPrice);
    await tx.manager.save(variant);
    if (status === undefined || status === variant.status) return;
    await this.stateMachine.transition(tx, {
      machine: variantMachine,
      entityType: StatusEntityType.PRODUCT_VARIANT,
      target: { table: 'product_variants', id: variant.id, expectedVersion: variant.version },
      from: variant.status,
      event: status === VariantStatus.ACTIVE ? 'ENABLE' : 'DISABLE',
      actor: { type: ActorType.STAFF, id: actorId },
    });
  }

  private async axes(manager: EntityManager, productId: string): Promise<string[]> {
    const axes = await manager.find(ProductVariantAxis, {
      where: { productId },
      order: { sortOrder: 'ASC' },
    });
    return axes.map((axis) => axis.attributeId);
  }

  /** Active values of these attributes, by id. */
  private async usableValues(
    manager: EntityManager,
    attributeIds: string[],
    ids: string[],
  ): Promise<Map<string, AttributeValue>> {
    const values = await manager.findBy(AttributeValue, {
      id: In([...new Set(ids)]),
      attributeId: In(attributeIds),
      isActive: true,
    });
    return new Map(values.map((v) => [v.id, v]));
  }

  /** SKUs and barcodes given by a person must be unused, also among each other. */
  private async assertCodesFree(
    manager: EntityManager,
    inputs: readonly { sku?: string; barcode?: string | null }[],
    list: string | null,
  ): Promise<void> {
    for (const field of ['sku', 'barcode'] as const) {
      const given = inputs.map((input) => input[field] ?? null);
      const codes = given.filter((code) => code !== null);
      if (!codes.length) continue;
      const taken = new Set(
        (await manager.findBy(ProductVariant, { [field]: In(codes) })).map((v) => v[field]),
      );
      for (const [index, code] of given.entries()) {
        if (code === null) continue;
        if (taken.has(code)) {
          throw takenField(
            list ? `${list}.${index}.${field}` : field,
            field === 'sku' ? 'Another variant uses this SKU' : 'Another variant uses this barcode',
          );
        }
        taken.add(code);
      }
    }
  }

  /** The wanted SKUs, with `-2`, `-3`, … where one is in use or in `reserved`. */
  private async freeSkus(
    manager: EntityManager,
    wanted: string[],
    reserved: string[] = [],
  ): Promise<string[]> {
    const prefixes = [...new Set(wanted.map((sku) => likeTerm(sku).slice(1)))];
    const rows = (await manager.query(
      `SELECT sku FROM product_variants WHERE deleted_at IS NULL AND sku LIKE ANY($1::text[])`,
      [prefixes],
    )) as { sku: string }[];
    const taken = new Set([...reserved, ...rows.map((r) => r.sku)]);
    return wanted.map((sku) => {
      let free = sku;
      for (let n = 2; taken.has(free); n += 1) {
        const suffix = `-${n}`;
        free = `${sku.slice(0, ProductLimits.SKU_MAX - suffix.length)}${suffix}`;
      }
      taken.add(free);
      return free;
    });
  }
}

function suggestedSku(slug: string, values: readonly AttributeValue[]): string {
  return suggestSku(
    slug,
    values.map((v) => v.code),
    ProductLimits.SKU_MAX,
  );
}

function toValueView(value: AttributeValue): VariantValueView {
  return {
    attributeId: value.attributeId,
    valueId: value.id,
    labelEn: value.labelEn,
    labelUr: value.labelUr,
    colorHex: value.colorHex,
  };
}

function pick(variants: readonly ProductVariant[], { id, version }: VariantRef): ProductVariant {
  const variant = variants.find((v) => v.id === id);
  if (!variant) throw DomainError.notFound('Variant not found');
  if (variant.version !== version) throw versionConflict();
  return variant;
}

function assertPrices(price: number, compareAtPrice: number | null, prefix = ''): void {
  if (compareAtPrice !== null && compareAtPrice <= price) {
    throw DomainError.invalidField(
      `${prefix}compareAtPrice`,
      'abovePrice',
      'The old price must be higher than the price',
    );
  }
}

function tooManyVariants(field: string): DomainError {
  return DomainError.invalidField(
    field,
    'arrayMaxSize',
    `A product can have at most ${ProductLimits.VARIANTS_MAX} variants`,
  );
}

async function replaceImages(
  manager: EntityManager,
  variantId: string,
  imageIds: string[],
): Promise<void> {
  const current = await manager.findBy(VariantImage, { variantId });
  const removed = current.filter((row) => !imageIds.includes(row.imageId));
  if (removed.length) await manager.remove(removed);
  for (const [sortOrder, imageId] of imageIds.entries()) {
    const row = current.find((r) => r.imageId === imageId);
    if (row?.sortOrder === sortOrder) continue;
    await manager.save(
      Object.assign(row ?? manager.create(VariantImage, { variantId, imageId }), { sortOrder }),
    );
  }
}
