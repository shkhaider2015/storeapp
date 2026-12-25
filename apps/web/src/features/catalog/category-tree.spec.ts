import { categoryOptions, shifted, siblingOrder, subtreeIds, toTree } from './category-tree';

const CATEGORIES = [
  { id: 'clothing', parentId: null },
  { id: 'men', parentId: 'clothing' },
  { id: 'shirts', parentId: 'men' },
  { id: 'women', parentId: 'clothing' },
  { id: 'perfume', parentId: null },
];

it('toTree nests children in order and leaves out empty lists', () => {
  const tree = toTree(CATEGORIES);
  expect(tree.map((c) => c.id)).toEqual(['clothing', 'perfume']);
  expect(tree[0]!.children?.map((c) => c.id)).toEqual(['men', 'women']);
  expect(tree[1]).not.toHaveProperty('children');
});

it('subtreeIds includes the category and all levels below it', () => {
  expect([...subtreeIds(CATEGORIES, 'clothing')]).toEqual(['clothing', 'men', 'shirts', 'women']);
  expect([...subtreeIds(CATEGORIES, 'perfume')]).toEqual(['perfume']);
});

it('siblingOrder swaps neighbours under the same parent and stops at the ends', () => {
  expect(siblingOrder(CATEGORIES, CATEGORIES[1]!, 1)).toEqual(['women', 'men']);
  expect(siblingOrder(CATEGORIES, CATEGORIES[1]!, -1)).toBeNull();
  expect(siblingOrder(CATEGORIES, CATEGORIES[4]!, -1)).toEqual(['perfume', 'clothing']);
});

it('shifted does not change its input', () => {
  const items = ['a', 'b'];
  expect(shifted(items, 0, 1)).toEqual(['b', 'a']);
  expect(shifted(items, 1, 1)).toBeNull();
  expect(items).toEqual(['a', 'b']);
});

it('categoryOptions names categories and closes the ones that cannot be chosen', () => {
  const named = CATEGORIES.map((c) => ({
    ...c,
    nameEn: c.id,
    nameUr: c.id === 'men' ? 'مرد' : null,
  }));
  const [clothing, perfume] = categoryOptions(named, 'ur', { leavesOnly: true });
  expect(clothing).toMatchObject({ value: 'clothing', title: 'clothing', disabled: true });
  expect(clothing!.children![0]).toMatchObject({ title: 'مرد', disabled: true });
  expect(clothing!.children![1]).toMatchObject({ value: 'women', disabled: false });
  expect(perfume!.disabled).toBe(false);
  expect(categoryOptions(named, 'en', { excludeId: 'perfume' })[1]!.disabled).toBe(true);
});
