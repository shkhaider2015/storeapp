import { CategoryStatus } from '@storeapp/shared';
import { type Category } from '../entities/category.entity';

/** One ltree label: the id without hyphens (labels allow letters, digits and `_`). */
export function pathLabel(id: string): string {
  return id.replaceAll('-', '');
}

export interface CategoryNode {
  category: Category;
  /** Published and active, and so is every ancestor. */
  visible: boolean;
  /** Its own setting, or the nearest ancestor's. */
  returnable: boolean;
}

/**
 * Categories in display order (each parent directly before its children) with the values
 * they inherit. Needs every category that is not deleted.
 */
export function buildCategoryTree(categories: readonly Category[]): CategoryNode[] {
  const children = new Map<string | null, Category[]>();
  for (const category of categories) {
    const siblings = children.get(category.parentId);
    if (siblings) siblings.push(category);
    else children.set(category.parentId, [category]);
  }
  const out: CategoryNode[] = [];
  const visit = (parentId: string | null, parent: CategoryNode | null) => {
    const siblings = (children.get(parentId) ?? []).sort(
      (a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id),
    );
    for (const category of siblings) {
      const node: CategoryNode = {
        category,
        visible:
          category.status === CategoryStatus.PUBLISHED &&
          category.isActive &&
          (parent?.visible ?? true),
        returnable: category.isReturnable ?? parent?.returnable ?? true,
      };
      out.push(node);
      visit(category.id, node);
    }
  };
  visit(null, null);
  return out;
}
