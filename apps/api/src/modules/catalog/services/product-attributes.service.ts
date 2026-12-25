import { HttpStatus, Injectable } from '@nestjs/common';
import { AttributeRole, AttributeType, ErrorCode } from '@storeapp/shared';
import { In } from 'typeorm';
import { DomainError, type ErrorDetail } from '../../../core/http/domain-error';
import { AttributeValue } from '../entities/attribute-value.entity';
import { type Attribute } from '../entities/attribute.entity';
import { ProductSpecification } from '../entities/product-specification.entity';
import { ProductVariantAxis } from '../entities/product-variant-axis.entity';
import { sameIds } from './catalog-rules';
import { CategoryAttributesService } from './category-attributes.service';
import { ProductRecordsService } from './product-records.service';
import { type ProductView } from './product-view';

export interface SpecificationInput {
  attributeId: string;
  valueIds?: string[];
  textEn?: string | null;
  textUr?: string | null;
  numberValue?: number | null;
}

type SpecificationColumns = Pick<
  ProductSpecification,
  'attributeId' | 'attributeValueId' | 'textEn' | 'textUr' | 'numberValue'
>;

/** Specifications and variant axes: the attributes a product takes from its category. */
@Injectable()
export class ProductAttributesService {
  constructor(
    private readonly records: ProductRecordsService,
    private readonly categoryAttributes: CategoryAttributesService,
  ) {}

  /** Replaces every specification. */
  setSpecifications(
    id: string,
    version: number,
    inputs: SpecificationInput[],
    actorId: string,
  ): Promise<ProductView> {
    return this.records.edit(id, { version, actorId }, async ({ manager, product }) => {
      const current = await manager.findBy(ProductSpecification, { productId: product.id });
      const assigned = await this.categoryAttributes.effective(manager, product.primaryCategoryId);
      const attributes = new Map(
        assigned
          .filter((a) => a.role === AttributeRole.SPECIFICATION)
          .map((a) => [a.attributeId, a.attribute]),
      );
      const values = new Map(
        (
          await manager.findBy(AttributeValue, { id: In(inputs.flatMap((i) => i.valueIds ?? [])) })
        ).map((v) => [v.id, v]),
      );
      // A value that was switched off since may stay, but not be chosen again.
      const used = new Set(current.map((s) => s.attributeValueId));
      const usable = (valueId: string, attributeId: string) => {
        const value = values.get(valueId);
        return value?.attributeId === attributeId && (value.isActive || used.has(valueId));
      };

      const errors: ErrorDetail[] = [];
      const wanted = inputs.flatMap((input, index) => {
        const attribute = attributes.get(input.attributeId);
        const result = specificationRows(input, attribute, usable);
        if (Array.isArray(result)) return result;
        errors.push({ ...result, field: `specifications.${index}.${result.field}` });
        return [];
      });
      if (errors.length) {
        throw new DomainError(
          ErrorCode.VALIDATION_FAILED,
          'Some specifications are not valid',
          HttpStatus.BAD_REQUEST,
          errors,
        );
      }

      const rowKey = (s: { attributeId: string; attributeValueId: string | null }) =>
        `${s.attributeId}:${s.attributeValueId ?? ''}`;
      const wantedKeys = new Set(wanted.map(rowKey));
      const removed = current.filter((s) => !wantedKeys.has(rowKey(s)));
      if (removed.length) await manager.remove(removed);
      const byKey = new Map(current.map((s) => [rowKey(s), s]));
      for (const row of wanted) {
        const existing = byKey.get(rowKey(row));
        await manager.save(
          existing
            ? Object.assign(existing, row)
            : manager.create(ProductSpecification, { ...row, productId: product.id }),
        );
      }
    });
  }

  /**
   * The attributes the product's variants differ in, in display order. Once there are
   * variants only the order can change: each has a value for exactly these.
   */
  setAxes(
    id: string,
    version: number,
    attributeIds: string[],
    actorId: string,
  ): Promise<ProductView> {
    return this.records.edit(id, { version, actorId }, async ({ manager, product, variants }) => {
      const current = await manager.findBy(ProductVariantAxis, { productId: product.id });
      const currentIds = current.map((axis) => axis.attributeId);
      if (variants.length && !sameIds(attributeIds, currentIds)) {
        throw DomainError.conflict(
          ErrorCode.PRODUCT_HAS_VARIANTS,
          'Delete the variants before changing what they differ in',
        );
      }
      const assigned = await this.categoryAttributes.effective(manager, product.primaryCategoryId);
      for (const [index, attributeId] of attributeIds.entries()) {
        if (currentIds.includes(attributeId)) continue;
        const match = assigned.find((a) => a.attributeId === attributeId);
        if (match?.role !== AttributeRole.VARIANT || !match.attribute.isActive) {
          throw DomainError.invalidField(
            `attributeIds.${index}`,
            'variantAttribute',
            'Not an active variant attribute of the product\u2019s category',
          );
        }
      }
      const removed = current.filter((axis) => !attributeIds.includes(axis.attributeId));
      if (removed.length) await manager.remove(removed);
      for (const [sortOrder, attributeId] of attributeIds.entries()) {
        const axis =
          current.find((a) => a.attributeId === attributeId) ??
          manager.create(ProductVariantAxis, { productId: product.id, attributeId });
        await manager.save(Object.assign(axis, { sortOrder }));
      }
    });
  }
}

/** The rows one input becomes, or what is wrong with it. */
export function specificationRows(
  input: SpecificationInput,
  attribute: Pick<Attribute, 'id' | 'type' | 'isActive'> | undefined,
  usable: (valueId: string, attributeId: string) => boolean,
): SpecificationColumns[] | { field: string; rules: string[]; message: string } {
  const { attributeId } = input;
  const problem = (field: string, rule: string, message: string) => ({
    field,
    rules: [rule],
    message,
  });
  if (!attribute) {
    return problem('attributeId', 'specification', 'Not a specification of this category');
  }
  const empty = { attributeId, attributeValueId: null, textEn: null, textUr: null };
  const given = {
    valueIds: Boolean(input.valueIds?.length),
    textEn: Boolean(input.textEn),
    textUr: Boolean(input.textUr),
    numberValue: typeof input.numberValue === 'number',
  };
  const allowed: readonly (keyof typeof given)[] =
    attribute.type === AttributeType.TEXT
      ? ['textEn', 'textUr']
      : attribute.type === AttributeType.NUMBER
        ? ['numberValue']
        : ['valueIds'];
  const extra = (Object.keys(given) as (keyof typeof given)[]).find(
    (field) => given[field] && !allowed.includes(field),
  );
  if (extra) return problem(extra, 'isEmpty', `Does not apply to ${attribute.type} attributes`);
  const [main] = allowed;
  if (!given[main!]) return problem(main!, 'isDefined', 'A value is required');

  switch (attribute.type) {
    case AttributeType.TEXT:
      return [{ ...empty, textEn: input.textEn!, textUr: input.textUr ?? null, numberValue: null }];
    case AttributeType.NUMBER:
      return [{ ...empty, numberValue: input.numberValue! }];
    default: {
      const bad = input.valueIds!.findIndex((id) => !usable(id, attributeId));
      if (bad >= 0) return problem(`valueIds.${bad}`, 'exists', 'Not an active value');
      return input.valueIds!.map((attributeValueId) => ({
        ...empty,
        attributeValueId,
        numberValue: null,
      }));
    }
  }
}
