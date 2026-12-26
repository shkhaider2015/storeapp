import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  ATTRIBUTE_BILINGUAL_FIELDS,
  ATTRIBUTE_TYPE_RULES,
  ATTRIBUTE_VALUE_BILINGUAL_FIELDS,
  AttributeType,
  CatalogLimits,
  ErrorCode,
  FilterDisplay,
  numericValueIdentity,
} from '@storeapp/shared';
import { DataSource, type EntityManager } from 'typeorm';
import { DomainError } from '../../../core/http/domain-error';
import { TransactionService } from '../../../core/state-machine/transaction.service';
import { SearchService } from '../../search/search.service';
import { AttributeValue } from '../entities/attribute-value.entity';
import { Attribute } from '../entities/attribute.entity';
import { CategoryAttribute } from '../entities/category-attribute.entity';
import { CatalogStructureChangedEvent } from '../events/catalog.events';
import {
  assertUrduComplete,
  assignDefined,
  lockCatalogStructure,
  sameIds,
  takenField,
  versionConflict,
} from './catalog-rules';

export type AttributeView = Attribute & { valueCount: number; categoryCount: number };

export interface CreateAttributeInput {
  code: string;
  type: AttributeType;
  nameEn: string;
  nameUr?: string | null;
  unit?: string | null;
  filterDisplay?: FilterDisplay;
  sortOrder?: number;
  isActive?: boolean;
}

export type UpdateAttributeInput = Partial<Omit<CreateAttributeInput, 'code' | 'type'>> & {
  version: number;
};

export interface CreateValueInput {
  code?: string;
  labelEn?: string;
  labelUr?: string | null;
  colorHex?: string | null;
  numericValue?: number;
  isActive?: boolean;
}

export interface UpdateValueInput {
  version: number;
  labelEn?: string;
  labelUr?: string | null;
  colorHex?: string;
  isActive?: boolean;
}

/**
 * Attributes and their values (`catalog.manage`). An active attribute or value is a
 * published one, so it needs its Urdu text (CLAUDE.md rule 23).
 */
@Injectable()
export class AttributesService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tx: TransactionService,
    private readonly search: SearchService,
  ) {}

  async list(): Promise<AttributeView[]> {
    const attributes = await this.dataSource.manager.find(Attribute, {
      order: { sortOrder: 'ASC', nameEn: 'ASC' },
    });
    return this.views(this.dataSource.manager, attributes);
  }

  get(id: string): Promise<AttributeView> {
    return this.view(this.dataSource.manager, id);
  }

  create(input: CreateAttributeInput): Promise<AttributeView> {
    return this.tx.run(async ({ manager }) => {
      if (await manager.existsBy(Attribute, { code: input.code })) {
        throw takenField('code', 'Another attribute uses this code');
      }
      const attribute = manager.create(Attribute, {
        ...input,
        nameUr: input.nameUr ?? null,
        unit: input.unit ?? null,
        filterDisplay: input.filterDisplay ?? ATTRIBUTE_TYPE_RULES[input.type].filterDisplays[0]!,
        sortOrder: input.sortOrder ?? 0,
        isActive: input.isActive ?? false,
      });
      assertValidAttribute(attribute);
      await manager.save(attribute);
      return this.view(manager, attribute.id);
    });
  }

  update(id: string, { version, ...changes }: UpdateAttributeInput): Promise<AttributeView> {
    return this.tx.run(async (tx) => {
      const { manager } = tx;
      // With the assignments, so nobody makes it filterable while its filter goes away.
      await lockCatalogStructure(manager);
      const attribute = await this.lock(manager, id);
      if (attribute.version !== version) throw versionConflict();
      assignDefined<Attribute>(attribute, changes);
      assertValidAttribute(attribute);
      if (
        attribute.filterDisplay === FilterDisplay.NONE &&
        (await manager.existsBy(CategoryAttribute, { attributeId: id, isFilterable: true }))
      ) {
        throw inUse('Some categories offer this attribute as a filter');
      }
      await manager.save(attribute);
      tx.publishAfterCommit(new CatalogStructureChangedEvent());
      return this.view(manager, id);
    });
  }

  async remove(id: string, version: number): Promise<void> {
    await this.tx.run(async ({ manager }) => {
      await lockCatalogStructure(manager);
      const attribute = await this.lock(manager, id);
      if (attribute.version !== version) throw versionConflict();
      if (await manager.existsBy(CategoryAttribute, { attributeId: id })) {
        throw inUse('Remove this attribute from every category first');
      }
      await manager.softRemove(attribute);
    });
  }

  async listValues(attributeId: string): Promise<AttributeValue[]> {
    await this.find(this.dataSource.manager, attributeId);
    return this.values(this.dataSource.manager, attributeId);
  }

  createValue(attributeId: string, input: CreateValueInput): Promise<AttributeValue> {
    return this.tx.run(async ({ manager }) => {
      // Locks the attribute: values are added one at a time, so order and limit hold.
      const attribute = await this.lock(manager, attributeId);
      if (!ATTRIBUTE_TYPE_RULES[attribute.type].hasValues) {
        throw DomainError.invalidField(
          'attributeId',
          'isIn',
          'Text attributes have no predefined values',
        );
      }
      const current = await this.values(manager, attributeId);
      if (current.length >= CatalogLimits.ATTRIBUTE_VALUES_MAX) {
        throw DomainError.invalidField(
          'attributeId',
          'arrayMaxSize',
          'This attribute has too many values',
        );
      }
      const fields = valueFields(attribute.type, input);
      if (current.some((v) => v.code === fields.code)) {
        throw takenField(
          attribute.type === AttributeType.NUMBER ? 'numericValue' : 'code',
          'This attribute already has that value',
        );
      }
      const value = manager.create(AttributeValue, {
        ...fields,
        attributeId,
        isActive: input.isActive ?? false,
        sortOrder: (current.at(-1)?.sortOrder ?? -1) + 1,
      });
      if (value.isActive) assertUrduComplete(value, ATTRIBUTE_VALUE_BILINGUAL_FIELDS);
      return manager.save(value);
    });
  }

  updateValue(
    attributeId: string,
    valueId: string,
    { version, ...changes }: UpdateValueInput,
  ): Promise<AttributeValue> {
    return this.tx.run(async (tx) => {
      const { manager } = tx;
      // A new label changes the products' search text: keep product edits out meanwhile.
      await lockCatalogStructure(manager);
      const attribute = await this.lock(manager, attributeId);
      const value = await this.findValue(manager, attributeId, valueId, version);
      if (attribute.type === AttributeType.NUMBER) {
        const field = (['labelEn', 'labelUr'] as const).find((f) => changes[f] !== undefined);
        if (field)
          throw DomainError.invalidField(
            field,
            'isEmpty',
            'Number values are labelled by the number',
          );
      }
      if (changes.colorHex !== undefined && attribute.type !== AttributeType.COLOR_SWATCH) {
        throw DomainError.invalidField(
          'colorHex',
          'isEmpty',
          'Only colour attributes have a colour',
        );
      }
      const oldLabels = [value.labelEn, value.labelUr];
      assignDefined<AttributeValue>(value, {
        ...changes,
        colorHex: changes.colorHex?.toUpperCase(),
      });
      if (value.isActive) assertUrduComplete(value, ATTRIBUTE_VALUE_BILINGUAL_FIELDS);
      const saved = await manager.save(value);
      if (saved.labelEn !== oldLabels[0] || saved.labelUr !== oldLabels[1]) {
        await this.search.indexValueProducts(manager, valueId);
      }
      tx.publishAfterCommit(new CatalogStructureChangedEvent());
      return saved;
    });
  }

  reorderValues(attributeId: string, ids: string[]): Promise<AttributeValue[]> {
    return this.tx.run(async (tx) => {
      const { manager } = tx;
      await this.lock(manager, attributeId);
      const current = await this.values(manager, attributeId);
      const currentIds = current.map((v) => v.id);
      if (!sameIds(ids, currentIds)) throw versionConflict();
      const byId = new Map(current.map((v) => [v.id, v]));
      for (const [index, id] of ids.entries()) {
        const value = byId.get(id)!;
        if (value.sortOrder === index) continue;
        value.sortOrder = index;
        await manager.save(value);
      }
      tx.publishAfterCommit(new CatalogStructureChangedEvent());
      return this.values(manager, attributeId);
    });
  }

  async removeValue(attributeId: string, valueId: string, version: number): Promise<void> {
    await this.tx.run(async ({ manager }) => {
      await lockCatalogStructure(manager);
      await this.lock(manager, attributeId);
      const value = await this.findValue(manager, attributeId, valueId, version);
      if (await isValueUsed(manager, valueId)) throw inUse('Some products use this value');
      await manager.softRemove(value);
    });
  }

  private values(manager: EntityManager, attributeId: string): Promise<AttributeValue[]> {
    return manager.find(AttributeValue, {
      where: { attributeId },
      order: { sortOrder: 'ASC', id: 'ASC' },
    });
  }

  private async findValue(
    manager: EntityManager,
    attributeId: string,
    id: string,
    version: number,
  ): Promise<AttributeValue> {
    const value = await manager.findOneBy(AttributeValue, { id, attributeId });
    if (!value) throw DomainError.notFound('Attribute value not found');
    if (value.version !== version) throw versionConflict();
    return value;
  }

  private async find(manager: EntityManager, id: string): Promise<Attribute> {
    const attribute = await manager.findOneBy(Attribute, { id });
    if (!attribute) throw DomainError.notFound('Attribute not found');
    return attribute;
  }

  private async lock(manager: EntityManager, id: string): Promise<Attribute> {
    const attribute = await manager.findOne(Attribute, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!attribute) throw DomainError.notFound('Attribute not found');
    return attribute;
  }

  private async view(manager: EntityManager, id: string): Promise<AttributeView> {
    const [view] = await this.views(manager, [await this.find(manager, id)]);
    return view!;
  }

  private async views(manager: EntityManager, attributes: Attribute[]): Promise<AttributeView[]> {
    if (!attributes.length) return [];
    const counts = (await manager.query(
      `SELECT a.id,
              (SELECT count(*)::int FROM attribute_values v
                WHERE v.attribute_id = a.id AND v.deleted_at IS NULL) AS value_count,
              (SELECT count(*)::int FROM category_attributes c
                WHERE c.attribute_id = a.id) AS category_count
         FROM attributes a WHERE a.id = ANY($1::uuid[])`,
      [attributes.map((a) => a.id)],
    )) as { id: string; value_count: number; category_count: number }[];
    const byId = new Map(counts.map((c) => [c.id, c]));
    return attributes.map((attribute) =>
      Object.assign(attribute, {
        valueCount: byId.get(attribute.id)?.value_count ?? 0,
        categoryCount: byId.get(attribute.id)?.category_count ?? 0,
      }),
    );
  }
}

function inUse(message: string): DomainError {
  return DomainError.conflict(ErrorCode.ATTRIBUTE_IN_USE, message);
}

async function isValueUsed(manager: EntityManager, valueId: string): Promise<boolean> {
  const [{ used }] = (await manager.query(
    `SELECT EXISTS (SELECT 1 FROM variant_attribute_values x
                      JOIN product_variants v ON v.id = x.variant_id AND v.deleted_at IS NULL
                     WHERE x.attribute_value_id = $1)
         OR EXISTS (SELECT 1 FROM product_specifications s
                      JOIN products p ON p.id = s.product_id AND p.deleted_at IS NULL
                     WHERE s.attribute_value_id = $1) AS used`,
    [valueId],
  )) as [{ used: boolean }];
  return used;
}

function assertValidAttribute(attribute: Attribute): void {
  const rules = ATTRIBUTE_TYPE_RULES[attribute.type];
  if (attribute.unit && !rules.hasUnit) {
    throw DomainError.invalidField('unit', 'isEmpty', 'Only number attributes have a unit');
  }
  if (!rules.filterDisplays.includes(attribute.filterDisplay)) {
    throw DomainError.invalidField(
      'filterDisplay',
      'isIn',
      `${attribute.type} attributes cannot be filtered with ${attribute.filterDisplay}`,
    );
  }
  if (attribute.isActive) assertUrduComplete(attribute, ATTRIBUTE_BILINGUAL_FIELDS);
}

/** The columns a new value gets for its attribute's type; refuses fields that don't apply. */
export function valueFields(
  type: AttributeType,
  input: CreateValueInput,
): Pick<AttributeValue, 'code' | 'labelEn' | 'labelUr' | 'colorHex' | 'numericValue'> {
  if (type === AttributeType.NUMBER) {
    if (input.numericValue === undefined) {
      throw DomainError.invalidField('numericValue', 'isDefined', 'A number is required');
    }
    for (const field of ['code', 'labelEn', 'labelUr', 'colorHex'] as const) {
      if (input[field]) {
        throw DomainError.invalidField(
          field,
          'isEmpty',
          'Number values are labelled by the number',
        );
      }
    }
    const { code, label } = numericValueIdentity(input.numericValue);
    return {
      code,
      labelEn: label,
      labelUr: label,
      colorHex: null,
      numericValue: input.numericValue,
    };
  }
  if (input.numericValue !== undefined) {
    throw DomainError.invalidField(
      'numericValue',
      'isEmpty',
      'Only number attributes have number values',
    );
  }
  if (!input.code) throw DomainError.invalidField('code', 'isDefined', 'A code is required');
  if (!input.labelEn)
    throw DomainError.invalidField('labelEn', 'isDefined', 'An English label is required');
  if (type === AttributeType.COLOR_SWATCH && !input.colorHex) {
    throw DomainError.invalidField('colorHex', 'isDefined', 'A colour is required');
  }
  if (type !== AttributeType.COLOR_SWATCH && input.colorHex) {
    throw DomainError.invalidField('colorHex', 'isEmpty', 'Only colour attributes have a colour');
  }
  return {
    code: input.code,
    labelEn: input.labelEn,
    labelUr: input.labelUr ?? null,
    colorHex: input.colorHex?.toUpperCase() ?? null,
    numericValue: null,
  };
}
