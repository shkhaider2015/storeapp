import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  ATTRIBUTE_TYPE_RULES,
  type AttributeRole,
  ErrorCode,
  FilterDisplay,
} from '@storeapp/shared';
import { DataSource, type EntityManager, In } from 'typeorm';
import { DomainError, type ErrorDetail } from '../../../core/http/domain-error';
import { TransactionService } from '../../../core/state-machine/transaction.service';
import { Attribute } from '../entities/attribute.entity';
import { CategoryAttribute } from '../entities/category-attribute.entity';
import { Category } from '../entities/category.entity';
import { CatalogStructureChangedEvent } from '../events/catalog.events';
import { lockCatalogStructure, versionConflict } from './catalog-rules';

export interface AssignmentInput {
  attributeId: string;
  role: AttributeRole;
  isRequired: boolean;
  isFilterable: boolean;
}

export interface AssignmentView extends AssignmentInput {
  attribute: Attribute;
}

export interface InheritedAssignmentView extends AssignmentView {
  from: { id: string; nameEn: string; nameUr: string | null };
}

export interface CategoryAttributesView {
  /** The category's version: send it back with PUT. */
  version: number;
  own: AssignmentView[];
  /** From the nearest ancestor that assigns each attribute; `own` entries win over these. */
  inherited: InheritedAssignmentView[];
}

/**
 * Which attributes a category's products have (docs/02-data-model.md §4). A category's
 * effective attributes are its own plus its ancestors'; along any branch an attribute
 * keeps one role.
 */
@Injectable()
export class CategoryAttributesService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tx: TransactionService,
  ) {}

  get(categoryId: string): Promise<CategoryAttributesView> {
    return this.view(this.dataSource.manager, categoryId);
  }

  /**
   * The attributes products of this category have, each with the settings of the nearest
   * category that assigns it. Inherited ones come first.
   */
  async effective(manager: EntityManager, categoryId: string): Promise<AssignmentView[]> {
    const { own, inherited } = await this.view(manager, categoryId);
    const nearest = new Map(own.map((a) => [a.attributeId, a]));
    return [
      ...inherited.map((a) => nearest.get(a.attributeId) ?? a),
      ...own.filter((a) => !inherited.some((i) => i.attributeId === a.attributeId)),
    ];
  }

  /** Replaces the category's own assignments; the order given is the display order. */
  replace(
    categoryId: string,
    version: number,
    wanted: AssignmentInput[],
  ): Promise<CategoryAttributesView> {
    return this.tx.run(async (tx) => {
      const { manager } = tx;
      await lockCatalogStructure(manager);
      const category = await manager.findOne(Category, {
        where: { id: categoryId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!category) throw DomainError.notFound('Category not found');
      if (category.version !== version) throw versionConflict();
      await this.assertUsable(manager, wanted);

      const current = await manager.findBy(CategoryAttribute, { categoryId });
      const wantedIds = new Set(wanted.map((w) => w.attributeId));
      const removed = current.filter((c) => !wantedIds.has(c.attributeId));
      if (removed.length) await manager.remove(removed);
      const byAttribute = new Map(current.map((c) => [c.attributeId, c]));
      for (const [sortOrder, input] of wanted.entries()) {
        const row =
          byAttribute.get(input.attributeId) ??
          manager.create(CategoryAttribute, { categoryId, attributeId: input.attributeId });
        await manager.save(
          Object.assign(row, {
            role: input.role,
            isRequired: input.isRequired,
            isFilterable: input.isFilterable,
            sortOrder,
          }),
        );
      }
      await this.assertRolesConsistent(manager, category.path);
      await this.assertProductsKeepAttributes(manager, category.path);
      // Assignments are separate rows: bump the category's version so stale edits conflict.
      await manager.query(
        `UPDATE categories SET version = version + 1, updated_at = now() WHERE id = $1`,
        [categoryId],
      );
      tx.publishAfterCommit(new CatalogStructureChangedEvent());
      return this.view(manager, categoryId);
    });
  }

  /**
   * Refuses an attribute that has different roles in a category and in one of its
   * descendants. Checks the branches through the category at `path`.
   */
  async assertRolesConsistent(manager: EntityManager, path: string): Promise<void> {
    const conflicts = (await manager.query(
      `SELECT DISTINCT a.attribute_id, d.id AS category_id
         FROM categories c
         JOIN category_attributes a ON a.category_id = c.id
         JOIN category_attributes b ON b.attribute_id = a.attribute_id AND b.role <> a.role
         JOIN categories d ON d.id = b.category_id
        WHERE c.path @> $1::ltree AND d.path <@ $1::ltree`,
      [path],
    )) as { attribute_id: string; category_id: string }[];
    if (!conflicts.length) return;
    throw DomainError.conflict(
      ErrorCode.ATTRIBUTE_ROLE_CONFLICT,
      'An attribute must have the same role in a category and its subcategories',
      conflicts.map((c) => ({
        field: 'attributes',
        attributeId: c.attribute_id,
        categoryId: c.category_id,
      })),
    );
  }

  /**
   * Refuses to take an attribute away from products that use it: every axis and
   * specification of a product must stay assigned, in its role, to the product's category
   * or one above it. Checks the products in and below the category at `path`.
   */
  async assertProductsKeepAttributes(manager: EntityManager, path: string): Promise<void> {
    const lost = (await manager.query(
      `SELECT DISTINCT u.attribute_id, d.id AS category_id
         FROM categories d
         JOIN products p ON p.primary_category_id = d.id AND p.deleted_at IS NULL
         JOIN (SELECT product_id, attribute_id, 'VARIANT' AS role FROM product_variant_axes
               UNION
               SELECT product_id, attribute_id, 'SPECIFICATION' FROM product_specifications) u
              ON u.product_id = p.id
        WHERE d.path <@ $1::ltree
          AND NOT EXISTS (
            SELECT 1 FROM category_attributes a
              JOIN categories c ON c.id = a.category_id
             WHERE c.path @> d.path AND a.attribute_id = u.attribute_id AND a.role = u.role)`,
      [path],
    )) as { attribute_id: string; category_id: string }[];
    if (!lost.length) return;
    throw DomainError.conflict(
      ErrorCode.ATTRIBUTE_IN_USE,
      'Products in this category use these attributes',
      lost.map((l) => ({
        field: 'attributes',
        attributeId: l.attribute_id,
        categoryId: l.category_id,
      })),
    );
  }

  private async assertUsable(manager: EntityManager, wanted: AssignmentInput[]): Promise<void> {
    const attributes = await manager.findBy(Attribute, {
      id: In(wanted.map((w) => w.attributeId)),
    });
    const byId = new Map(attributes.map((a) => [a.id, a]));
    const details = wanted.flatMap((w, index): ErrorDetail[] => {
      const attribute = byId.get(w.attributeId);
      const at = `attributes.${index}`;
      if (!attribute) {
        return [{ field: `${at}.attributeId`, rules: ['exists'], message: 'Unknown attribute' }];
      }
      const errors: ErrorDetail[] = [];
      if (!ATTRIBUTE_TYPE_RULES[attribute.type].roles.includes(w.role)) {
        errors.push({
          field: `${at}.role`,
          rules: ['isIn'],
          message: `${attribute.type} attributes cannot be ${w.role}`,
        });
      }
      if (w.isFilterable && attribute.filterDisplay === FilterDisplay.NONE) {
        errors.push({
          field: `${at}.isFilterable`,
          rules: ['isIn'],
          message: 'This attribute has no filter display',
        });
      }
      return errors;
    });
    if (details.length) {
      throw new DomainError(
        ErrorCode.VALIDATION_FAILED,
        'Some attributes cannot be assigned like this',
        HttpStatus.BAD_REQUEST,
        details,
      );
    }
  }

  private async view(manager: EntityManager, categoryId: string): Promise<CategoryAttributesView> {
    const category = await manager.findOneBy(Category, { id: categoryId });
    if (!category) throw DomainError.notFound('Category not found');
    const rows = await manager
      .createQueryBuilder(CategoryAttribute, 'ca')
      .innerJoinAndSelect('ca.category', 'c')
      .innerJoinAndSelect('ca.attribute', 'a')
      .where('c.path @> CAST(:path AS ltree)', { path: category.path })
      .orderBy('c.depth', 'ASC')
      .addOrderBy('ca.sortOrder', 'ASC')
      .getMany();

    // Top level first, so the nearest ancestor's settings replace the ones above it.
    const inherited = new Map<string, InheritedAssignmentView>();
    for (const row of rows) {
      if (row.categoryId === categoryId) continue;
      const from = row.category!;
      inherited.set(row.attributeId, {
        ...assignment(row),
        from: { id: from.id, nameEn: from.nameEn, nameUr: from.nameUr },
      });
    }
    return {
      version: category.version,
      own: rows.filter((row) => row.categoryId === categoryId).map(assignment),
      inherited: [...inherited.values()],
    };
  }
}

function assignment(row: CategoryAttribute): AssignmentView {
  return {
    attributeId: row.attributeId,
    attribute: row.attribute!,
    role: row.role,
    isRequired: row.isRequired,
    isFilterable: row.isFilterable,
  };
}
