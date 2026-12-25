import { CategoryStatus } from '@storeapp/shared';
import { type Category } from '../entities/category.entity';
import { buildCategoryTree, pathLabel } from './category-tree';

function category(id: string, parentId: string | null, extra: Partial<Category> = {}): Category {
  return {
    id,
    parentId,
    sortOrder: 0,
    status: CategoryStatus.PUBLISHED,
    isActive: true,
    isReturnable: parentId ? null : true,
    ...extra,
  } as Category;
}

describe('buildCategoryTree', () => {
  it('lists parents right before their children, siblings by sort order', () => {
    const nodes = buildCategoryTree([
      category('shirts', 'men'),
      category('women', 'clothing', { sortOrder: 1 }),
      category('perfume', null, { sortOrder: 1 }),
      category('men', 'clothing'),
      category('clothing', null),
    ]);
    expect(nodes.map((n) => n.category.id)).toEqual([
      'clothing',
      'men',
      'shirts',
      'women',
      'perfume',
    ]);
  });

  it.each([
    ['a draft parent', { status: CategoryStatus.DRAFT }],
    ['an inactive parent', { isActive: false }],
  ])('hides everything below %s', (_name, extra) => {
    const nodes = buildCategoryTree([
      category('clothing', null, extra),
      category('men', 'clothing'),
      category('shirts', 'men'),
    ]);
    expect(nodes.map((n) => n.visible)).toEqual([false, false, false]);
  });

  it('inherits "returnable" from the nearest category that sets it', () => {
    const nodes = buildCategoryTree([
      category('clothing', null, { isReturnable: true }),
      category('innerwear', 'clothing', { isReturnable: false }),
      category('socks', 'innerwear'),
      category('vests', 'innerwear', { isReturnable: true, sortOrder: 1 }),
    ]);
    expect(nodes.map((n) => n.returnable)).toEqual([true, false, false, true]);
  });
});

it('pathLabel removes hyphens, which ltree labels do not allow', () => {
  expect(pathLabel('0190a1b2-0000-7000-8000-00000000000a')).toBe(
    '0190a1b200007000800000000000000a',
  );
});
