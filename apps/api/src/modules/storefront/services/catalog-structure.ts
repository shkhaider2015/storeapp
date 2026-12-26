import { type AttributeType, type FilterDisplay } from '@storeapp/shared';
import { type StoreImageDto } from '../dto/store-image.dto';

/** Everything listings and product pages share, for visible categories; cached as one value. */
export interface CatalogStructure {
  /** Visible ones only, parents before their children. */
  categories: StructureCategory[];
  /** Active ones, in display order. */
  attributes: StructureAttribute[];
}

export interface StructureCategory {
  id: string;
  parentId: string | null;
  slug: string;
  nameEn: string;
  nameUr: string | null;
  descriptionEn: string | null;
  descriptionUr: string | null;
  seoTitleEn: string | null;
  seoTitleUr: string | null;
  seoDescriptionEn: string | null;
  seoDescriptionUr: string | null;
  image: StoreImageDto | null;
  returnable: boolean;
  updatedAt: string;
  /** Its own assignments only, in display order. */
  assignments: { attributeId: string; isFilterable: boolean }[];
}

export interface StructureAttribute {
  id: string;
  code: string;
  nameEn: string;
  nameUr: string | null;
  type: AttributeType;
  unit: string | null;
  filterDisplay: FilterDisplay;
  /** In display order. Inactive ones too: products may still use them. */
  values: StructureValue[];
}

export interface StructureValue {
  id: string;
  code: string;
  labelEn: string;
  labelUr: string | null;
  colorHex: string | null;
}

/** From the top level down to the category itself. */
export function categoryTrail(structure: CatalogStructure, id: string): StructureCategory[] {
  const byId = new Map(structure.categories.map((c) => [c.id, c]));
  const trail: StructureCategory[] = [];
  for (let at = byId.get(id); at; at = at.parentId ? byId.get(at.parentId) : undefined) {
    trail.unshift(at);
  }
  return trail;
}

/** The category and every visible one below it. */
export function subtreeIds(structure: CatalogStructure, id: string): string[] {
  const ids = new Set([id]);
  // Parents come first, so one pass is enough.
  for (const c of structure.categories) if (c.parentId && ids.has(c.parentId)) ids.add(c.id);
  return [...ids];
}

/** Attribute ids of a category's products: inherited ones first, as in the admin. */
export function attributeOrder(structure: CatalogStructure, categoryId: string): string[] {
  const ids = categoryTrail(structure, categoryId).flatMap((c) =>
    c.assignments.map((a) => a.attributeId),
  );
  return [...new Set(ids)];
}

/**
 * The attributes a listing can be filtered by. In a category: those filterable there, where
 * the nearest assignment decides. Without one (search, all products): those filterable
 * in any category.
 */
export function filterAttributes(
  structure: CatalogStructure,
  categoryId: string | null,
): StructureAttribute[] {
  if (categoryId === null) {
    const ids = new Set(
      structure.categories.flatMap((c) =>
        c.assignments.filter((a) => a.isFilterable).map((a) => a.attributeId),
      ),
    );
    return structure.attributes.filter((a) => ids.has(a.id));
  }
  const filterable = new Map(
    categoryTrail(structure, categoryId).flatMap((c) =>
      c.assignments.map((a) => [a.attributeId, a.isFilterable] as const),
    ),
  );
  const byId = new Map(structure.attributes.map((a) => [a.id, a]));
  return attributeOrder(structure, categoryId).flatMap((id) =>
    filterable.get(id) ? (byId.get(id) ?? []) : [],
  );
}
