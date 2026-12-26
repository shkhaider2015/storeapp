import type { EntityManager } from 'typeorm';

/**
 * Text search over the catalog. Listings work on the ids it returns, so another engine
 * can replace Postgres without touching them (docs/01-architecture.md §8).
 */
export abstract class SearchService {
  /** Published products that match in either language, best match first. */
  abstract searchProducts(text: string, limit: number): Promise<string[]>;

  /** Which of these categories have the text in their name, best match first. */
  abstract searchCategories(
    text: string,
    among: readonly string[],
    limit: number,
  ): Promise<string[]>;

  /** Call in the transaction that changed what customers can find these products by. */
  abstract indexProducts(manager: EntityManager, productIds: readonly string[]): Promise<void>;

  /** After a category or its place in the tree changed: every product in and below it. */
  abstract indexCategoryProducts(manager: EntityManager, categoryId: string): Promise<void>;

  /** After the label of an attribute value changed. */
  abstract indexValueProducts(manager: EntityManager, valueId: string): Promise<void>;
}
