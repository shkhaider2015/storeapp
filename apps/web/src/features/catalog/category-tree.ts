import { type Locale } from '@storeapp/shared';
import { localName } from './localized';

/** The parts of a category the tree helpers need. */
interface Node {
  id: string;
  parentId: string | null;
}

export type TreeNode<T> = T & { children?: TreeNode<T>[] };

/** Nests a flat list (parents before children, siblings in order), for Table and TreeSelect. */
export function toTree<T extends Node>(categories: readonly T[]): TreeNode<T>[] {
  const roots: TreeNode<T>[] = [];
  const byId = new Map<string, TreeNode<T>>();
  for (const category of categories) {
    const node: TreeNode<T> = { ...category };
    byId.set(category.id, node);
    const parent = category.parentId ? byId.get(category.parentId) : undefined;
    // No empty `children`: Ant Design would draw an expand button.
    if (parent) (parent.children ??= []).push(node);
    else roots.push(node);
  }
  return roots;
}

/** The category and everything below it: places it cannot move to. */
export function subtreeIds(categories: readonly Node[], id: string): Set<string> {
  const ids = new Set([id]);
  for (const category of categories) {
    if (category.parentId && ids.has(category.parentId)) ids.add(category.id);
  }
  return ids;
}

/** `ids` with the item at `index` moved one place, or null at either end. */
export function shifted<T>(items: readonly T[], index: number, by: -1 | 1): T[] | null {
  const target = index + by;
  if (index < 0 || target < 0 || target >= items.length) return null;
  const next = [...items];
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
}

/** The new order of a category's siblings after moving it one place, or null at the end. */
export function siblingOrder(
  categories: readonly Node[],
  category: Node,
  by: -1 | 1,
): string[] | null {
  const siblings = categories.filter((c) => c.parentId === category.parentId).map((c) => c.id);
  return shifted(siblings, siblings.indexOf(category.id), by);
}

export interface CategoryOption extends Node {
  value: string;
  title: string;
  disabled: boolean;
}

/**
 * Categories for a TreeSelect. With `leavesOnly` those with subcategories can be opened
 * but not chosen.
 */
export function categoryOptions(
  categories: readonly (Node & { nameEn: string; nameUr: string | null })[],
  locale: Locale,
  { leavesOnly = false, excludeId }: { leavesOnly?: boolean; excludeId?: string } = {},
): TreeNode<CategoryOption>[] {
  const parents = new Set(categories.map((c) => c.parentId));
  return toTree(
    categories.map((c) => ({
      id: c.id,
      parentId: c.parentId,
      value: c.id,
      title: localName(c, locale),
      disabled: c.id === excludeId || (leavesOnly && parents.has(c.id)),
    })),
  );
}
