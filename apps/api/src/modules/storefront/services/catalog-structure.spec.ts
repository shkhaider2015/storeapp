import { AttributeType, FilterDisplay } from '@storeapp/shared';
import {
  attributeOrder,
  type CatalogStructure,
  categoryTrail,
  filterAttributes,
  type StructureAttribute,
  type StructureCategory,
  subtreeIds,
} from './catalog-structure';

const attribute = (id: string) =>
  ({
    id,
    code: id,
    type: AttributeType.SELECT,
    filterDisplay: FilterDisplay.CHECKBOX,
  }) as StructureAttribute;
const category = (id: string, parentId: string | null, assignments: Record<string, boolean> = {}) =>
  ({
    id,
    parentId,
    assignments: Object.entries(assignments).map(([attributeId, isFilterable]) => ({
      attributeId,
      isFilterable,
    })),
  }) as StructureCategory;

const structure: CatalogStructure = {
  categories: [
    category('clothing', null, { color: true, care: false }),
    category('men', 'clothing', { fit: true }),
    // Turns the inherited colour filter off and offers care instead.
    category('kurtas', 'men', { color: false, care: true, retired: true }),
    category('women', 'clothing'),
    category('perfume', null, { volume: true }),
  ],
  // `retired` is assigned but inactive, so it is not in the list.
  attributes: ['care', 'color', 'fit', 'volume'].map(attribute),
};
const codes = (id: string | null) => filterAttributes(structure, id).map((a) => a.code);

describe('catalog structure', () => {
  it('walks up to the top level and down to every subcategory', () => {
    expect(categoryTrail(structure, 'kurtas').map((c) => c.id)).toEqual([
      'clothing',
      'men',
      'kurtas',
    ]);
    expect(categoryTrail(structure, 'hidden')).toEqual([]);
    expect(subtreeIds(structure, 'clothing')).toEqual(['clothing', 'men', 'kurtas', 'women']);
    expect(subtreeIds(structure, 'perfume')).toEqual(['perfume']);
  });

  it('puts inherited attributes first', () => {
    expect(attributeOrder(structure, 'kurtas')).toEqual(['color', 'care', 'fit', 'retired']);
  });

  it('filters by inherited attributes, the nearest assignment deciding', () => {
    expect(codes('clothing')).toEqual(['color']);
    expect(codes('men')).toEqual(['color', 'fit']);
    expect(codes('kurtas')).toEqual(['care', 'fit']);
    expect(codes('women')).toEqual(['color']);
  });

  it('offers what is filterable anywhere when there is no category', () => {
    expect(codes(null)).toEqual(['care', 'color', 'fit', 'volume']);
  });
});
