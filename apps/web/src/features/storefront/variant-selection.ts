import { type StoreProduct, type StoreVariant } from './types';

type Choices = Pick<StoreProduct, 'variants'>;

/** The variant a product page opens with: the one in the link, else one that can be bought. */
export function initialVariant({ variants }: Choices, sku?: string | null): StoreVariant {
  return variants.find((v) => v.sku === sku) ?? variants.find((v) => v.inStock) ?? variants[0]!;
}

/**
 * The variant to show after choosing `valueId` on axis `axis`. The other choices stay when
 * that combination exists; otherwise the closest one, preferably in stock.
 */
export function chooseValue(
  { variants }: Choices,
  current: StoreVariant,
  axis: number,
  valueId: string,
): StoreVariant {
  const kept = (v: StoreVariant) =>
    v.valueIds.filter((id, i) => i !== axis && id === current.valueIds[i]).length;
  const score = (v: StoreVariant) => kept(v) * 2 + (v.inStock ? 1 : 0);
  const candidates = variants.filter((v) => v.valueIds[axis] === valueId);
  // Sorting is stable, so equally good ones keep the store's order.
  return candidates.sort((a, b) => score(b) - score(a))[0] ?? current;
}

export type ValueState = 'available' | 'soldOut' | 'otherCombination';

/** What choosing a value leads to while the other choices stay as they are. */
export function valueState(
  { variants }: Choices,
  current: StoreVariant,
  axis: number,
  valueId: string,
): ValueState {
  const match = variants.find((v) =>
    v.valueIds.every((id, i) => id === (i === axis ? valueId : current.valueIds[i])),
  );
  if (!match) return 'otherCombination';
  return match.inStock ? 'available' : 'soldOut';
}
