import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  ActorType,
  CatalogLimits,
  CATEGORY_BILINGUAL_FIELDS,
  categoryMachine,
  CategoryStatus,
  ErrorCode,
  ImagePurpose,
  missingUrduFields,
  StatusEntityType,
} from '@storeapp/shared';
import { DataSource, type EntityManager, IsNull, Not } from 'typeorm';
import { uuidv7 } from '../../../core/database/uuid';
import { DomainError } from '../../../core/http/domain-error';
import { StateMachineService } from '../../../core/state-machine/state-machine.service';
import { TransactionService } from '../../../core/state-machine/transaction.service';
import { type ImageDto } from '../../media/dto/image.dto';
import { ImagesService } from '../../media/services/images.service';
import { SearchService } from '../../search/search.service';
import { CategoryAttribute } from '../entities/category-attribute.entity';
import { Category } from '../entities/category.entity';
import { CatalogStructureChangedEvent } from '../events/catalog.events';
import {
  assertUrduComplete,
  assignDefined,
  lockCatalogStructure,
  sameIds,
  takenField,
  versionConflict,
} from './catalog-rules';
import { CategoryAttributesService } from './category-attributes.service';
import { buildCategoryTree, type CategoryNode, pathLabel } from './category-tree';

export interface CategoryView {
  id: string;
  parentId: string | null;
  depth: number;
  slug: string;
  nameEn: string;
  nameUr: string | null;
  descriptionEn: string | null;
  descriptionUr: string | null;
  seoTitleEn: string | null;
  seoTitleUr: string | null;
  seoDescriptionEn: string | null;
  seoDescriptionUr: string | null;
  image: ImageDto | null;
  isReturnable: boolean | null;
  effectiveReturnable: boolean;
  isActive: boolean;
  status: CategoryStatus;
  visible: boolean;
  urduComplete: boolean;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface CategoryContent {
  slug: string;
  nameEn: string;
  nameUr?: string | null;
  descriptionEn?: string | null;
  descriptionUr?: string | null;
  seoTitleEn?: string | null;
  seoTitleUr?: string | null;
  seoDescriptionEn?: string | null;
  seoDescriptionUr?: string | null;
  imageId?: string | null;
  isReturnable?: boolean | null;
  isActive?: boolean;
}

export type CreateCategoryInput = CategoryContent & { parentId?: string | null };
export type UpdateCategoryInput = Partial<CategoryContent> & { version: number };

/**
 * The category tree (`catalog.manage`, docs/02-data-model.md §4). Every change to the
 * structure runs under one lock; `path` and `depth` always follow `parent_id`.
 */
@Injectable()
export class CategoriesService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tx: TransactionService,
    private readonly stateMachine: StateMachineService,
    private readonly categoryAttributes: CategoryAttributesService,
    private readonly images: ImagesService,
    private readonly search: SearchService,
  ) {}

  /** The whole tree, parents before their children. */
  async list(): Promise<CategoryView[]> {
    const { manager } = this.dataSource;
    return this.toViews(manager, await this.nodes(manager));
  }

  get(id: string): Promise<CategoryView> {
    return this.view(this.dataSource.manager, id);
  }

  create({ parentId = null, ...content }: CreateCategoryInput): Promise<CategoryView> {
    return this.tx.run(async ({ manager }) => {
      await lockCatalogStructure(manager);
      const parent = parentId ? await this.findParent(manager, parentId) : null;
      const depth = parent ? parent.depth + 1 : 0;
      if (depth >= CatalogLimits.CATEGORY_LEVELS_MAX) throw tooDeep();
      await this.assertSlugFree(manager, content.slug);
      if (content.imageId) await this.attachImage(manager, content.imageId);

      const id = uuidv7();
      await manager.save(
        manager.create(Category, {
          ...content,
          id,
          parentId,
          depth,
          path: childPath(parent, id),
          isReturnable: content.isReturnable ?? (parent ? null : true),
          isActive: content.isActive ?? true,
          sortOrder: await this.nextSortOrder(manager, parentId),
          status: CategoryStatus.DRAFT,
        }),
      );
      return this.view(manager, id);
    });
  }

  update(id: string, { version, ...changes }: UpdateCategoryInput): Promise<CategoryView> {
    return this.tx.run(async (tx) => {
      const { manager } = tx;
      // A new name changes the products' search text: keep product edits out meanwhile.
      await lockCatalogStructure(manager);
      const category = await this.lock(manager, id, version);
      if (changes.isReturnable === null && category.parentId === null) {
        throw DomainError.invalidField(
          'isReturnable',
          'isDefined',
          'A top-level category has no parent to inherit from',
        );
      }
      if (changes.slug !== undefined && changes.slug !== category.slug) {
        await this.assertSlugFree(manager, changes.slug, id);
      }
      const oldImageId = category.imageId;
      const oldNames = [category.nameEn, category.nameUr];
      if (changes.imageId && changes.imageId !== oldImageId) {
        await this.attachImage(manager, changes.imageId);
      }
      assignDefined<Category>(category, changes);
      if (category.status === CategoryStatus.PUBLISHED) {
        assertUrduComplete(category, CATEGORY_BILINGUAL_FIELDS);
      }
      await manager.save(category);
      if (oldImageId && oldImageId !== category.imageId) await this.images.release(tx, oldImageId);
      if (category.nameEn !== oldNames[0] || category.nameUr !== oldNames[1]) {
        await this.search.indexCategoryProducts(manager, id);
      }
      tx.publishAfterCommit(new CatalogStructureChangedEvent());
      return this.view(manager, id);
    });
  }

  /** Moves a category, with everything below it, to the end of another parent's children. */
  move(id: string, parentId: string | null, version: number): Promise<CategoryView> {
    return this.tx.run(async (tx) => {
      const { manager } = tx;
      await lockCatalogStructure(manager);
      const category = await this.lock(manager, id, version);
      if (category.parentId === parentId) return this.view(manager, id);

      const parent = parentId ? await this.findParent(manager, parentId) : null;
      if (parent && isWithin(parent.path, category.path)) {
        throw DomainError.conflict(
          ErrorCode.CATEGORY_MOVE_INVALID,
          'A category cannot be moved into itself or one of its subcategories',
        );
      }
      const oldPath = category.path;
      const oldDepth = category.depth;
      const depth = parent ? parent.depth + 1 : 0;
      const [{ deepest }] = (await manager.query(
        `SELECT max(depth)::int AS deepest FROM categories
          WHERE path <@ $1::ltree AND deleted_at IS NULL`,
        [oldPath],
      )) as [{ deepest: number }];
      if (depth + deepest - oldDepth >= CatalogLimits.CATEGORY_LEVELS_MAX) throw tooDeep();

      if (!parent && category.isReturnable === null) {
        // Nothing left to inherit from: keep the value it had.
        category.isReturnable = (await this.view(manager, id)).effectiveReturnable;
      }
      category.parentId = parentId;
      category.depth = depth;
      category.path = childPath(parent, id);
      category.sortOrder = await this.nextSortOrder(manager, parentId);
      await manager.save(category);
      // Derived columns only, so not audited; the move itself is (parentId).
      await manager.query(
        `UPDATE categories
            SET path = $2::ltree || subpath(path, nlevel($1::ltree)),
                depth = depth + $3::int
          WHERE path <@ $1::ltree AND path <> $1::ltree`,
        [oldPath, category.path, depth - oldDepth],
      );
      await this.categoryAttributes.assertRolesConsistent(manager, category.path);
      await this.categoryAttributes.assertProductsKeepAttributes(manager, category.path);
      await this.search.indexCategoryProducts(manager, id);
      tx.publishAfterCommit(new CatalogStructureChangedEvent());
      return this.view(manager, id);
    });
  }

  /** Sets the order of all children of one parent (null = the top level). */
  reorder(parentId: string | null, ids: string[]): Promise<CategoryView[]> {
    return this.tx.run(async (tx) => {
      const { manager } = tx;
      await lockCatalogStructure(manager);
      if (parentId) await this.findParent(manager, parentId);
      const siblings = await manager.find(Category, {
        where: { parentId: parentId ?? IsNull() },
        lock: { mode: 'pessimistic_write' },
      });
      const current = siblings.map((c) => c.id);
      // Someone added, moved or deleted a sibling since the screen was loaded.
      if (!sameIds(ids, current)) throw versionConflict();
      const byId = new Map(siblings.map((c) => [c.id, c]));
      for (const [index, id] of ids.entries()) {
        const category = byId.get(id)!;
        if (category.sortOrder === index) continue;
        category.sortOrder = index;
        await manager.save(category);
      }
      tx.publishAfterCommit(new CatalogStructureChangedEvent());
      return this.toViews(manager, await this.nodes(manager));
    });
  }

  publish(id: string, version: number, actorId: string): Promise<CategoryView> {
    return this.changeStatus(id, version, 'PUBLISH', actorId);
  }

  unpublish(id: string, version: number, actorId: string): Promise<CategoryView> {
    return this.changeStatus(id, version, 'UNPUBLISH', actorId);
  }

  async remove(id: string, version: number): Promise<void> {
    await this.tx.run(async (tx) => {
      const { manager } = tx;
      await lockCatalogStructure(manager);
      const category = await this.lock(manager, id, version);
      if (await manager.existsBy(Category, { parentId: id })) {
        throw DomainError.conflict(
          ErrorCode.CATEGORY_HAS_CHILDREN,
          'Move or delete the subcategories first',
        );
      }
      if (await this.hasProducts(manager, id)) {
        throw DomainError.conflict(
          ErrorCode.CATEGORY_HAS_PRODUCTS,
          'Move the products in this category first',
        );
      }
      // Assignments go too, so the attributes no longer count as in use.
      const assigned = await manager.findBy(CategoryAttribute, { categoryId: id });
      if (assigned.length) await manager.remove(assigned);
      const { imageId } = category;
      if (imageId) {
        category.imageId = null;
        await manager.save(category);
        await this.images.release(tx, imageId);
      }
      await manager.softRemove(category);
      tx.publishAfterCommit(new CatalogStructureChangedEvent());
    });
  }

  private changeStatus(
    id: string,
    version: number,
    event: 'PUBLISH' | 'UNPUBLISH',
    actorId: string,
  ): Promise<CategoryView> {
    return this.tx.run(async (tx) => {
      const category = await this.lock(tx.manager, id, version);
      if (event === 'PUBLISH') assertUrduComplete(category, CATEGORY_BILINGUAL_FIELDS);
      await this.stateMachine.transition(tx, {
        machine: categoryMachine,
        entityType: StatusEntityType.CATEGORY,
        target: { table: 'categories', id, expectedVersion: version },
        from: category.status,
        event,
        actor: { type: ActorType.STAFF, id: actorId },
      });
      tx.publishAfterCommit(new CatalogStructureChangedEvent());
      return this.view(tx.manager, id);
    });
  }

  private async lock(manager: EntityManager, id: string, version: number): Promise<Category> {
    const category = await manager.findOne(Category, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!category) throw notFound();
    if (category.version !== version) throw versionConflict();
    return category;
  }

  private async findParent(manager: EntityManager, id: string): Promise<Category> {
    const parent = await manager.findOneBy(Category, { id });
    if (!parent)
      throw DomainError.invalidField('parentId', 'exists', 'The parent category does not exist');
    return parent;
  }

  private async assertSlugFree(manager: EntityManager, slug: string, exceptId?: string) {
    const taken = await manager.existsBy(Category, {
      slug,
      ...(exceptId && { id: Not(exceptId) }),
    });
    if (taken) throw takenField('slug', 'Another category uses this slug');
  }

  private async hasProducts(manager: EntityManager, id: string): Promise<boolean> {
    const [{ found }] = (await manager.query(
      `SELECT EXISTS (
         SELECT 1 FROM products p
          WHERE p.deleted_at IS NULL
            AND (p.primary_category_id = $1
                 OR EXISTS (SELECT 1 FROM product_categories c
                             WHERE c.product_id = p.id AND c.category_id = $1))) AS found`,
      [id],
    )) as [{ found: boolean }];
    return found;
  }

  private async nextSortOrder(manager: EntityManager, parentId: string | null): Promise<number> {
    const last = await manager.maximum(Category, 'sortOrder', { parentId: parentId ?? IsNull() });
    return last === null ? 0 : last + 1;
  }

  private attachImage(manager: EntityManager, imageId: string): Promise<void> {
    return this.images.attach(manager, imageId, ImagePurpose.CATEGORY, 'imageId');
  }

  private async toViews(manager: EntityManager, nodes: CategoryNode[]): Promise<CategoryView[]> {
    const images = await this.images.findByIds(
      manager,
      nodes.map((n) => n.category.imageId),
    );
    return nodes.map((n) => toView(n, images.get(n.category.imageId ?? '') ?? null));
  }

  private async nodes(manager: EntityManager): Promise<CategoryNode[]> {
    return buildCategoryTree(await manager.find(Category));
  }

  private async view(manager: EntityManager, id: string): Promise<CategoryView> {
    // Inherited values need the ancestors; the whole tree is a few hundred rows at most.
    const node = (await this.nodes(manager)).find((n) => n.category.id === id);
    if (!node) throw notFound();
    const [view] = await this.toViews(manager, [node]);
    return view!;
  }
}

function notFound(): DomainError {
  return DomainError.notFound('Category not found');
}

function tooDeep(): DomainError {
  return DomainError.conflict(
    ErrorCode.CATEGORY_MOVE_INVALID,
    `Categories can be at most ${CatalogLimits.CATEGORY_LEVELS_MAX} levels deep`,
  );
}

function childPath(parent: Category | null, id: string): string {
  return parent ? `${parent.path}.${pathLabel(id)}` : pathLabel(id);
}

function isWithin(path: string, ancestor: string): boolean {
  return path === ancestor || path.startsWith(`${ancestor}.`);
}

function toView(
  { category: c, visible, returnable }: CategoryNode,
  image: ImageDto | null,
): CategoryView {
  return {
    id: c.id,
    parentId: c.parentId,
    depth: c.depth,
    slug: c.slug,
    nameEn: c.nameEn,
    nameUr: c.nameUr,
    descriptionEn: c.descriptionEn,
    descriptionUr: c.descriptionUr,
    seoTitleEn: c.seoTitleEn,
    seoTitleUr: c.seoTitleUr,
    seoDescriptionEn: c.seoDescriptionEn,
    seoDescriptionUr: c.seoDescriptionUr,
    image,
    isReturnable: c.isReturnable,
    effectiveReturnable: returnable,
    isActive: c.isActive,
    status: c.status,
    visible,
    urduComplete: missingUrduFields(c, CATEGORY_BILINGUAL_FIELDS).length === 0,
    version: c.version,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}
