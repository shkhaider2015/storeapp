import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { SearchService } from './search.service';

/**
 * How similar a word must be to one in a product's names to count as a misspelling of it
 * (pg_trgm word similarity, 0–1). "kurtha" scores 0.57 against "kurta". Two words that
 * only start with the same two letters reach 0.4, or 0.5 when the first has three letters.
 */
const SIMILARITY_MIN = 0.42;
const SIMILARITY_MIN_SHORT = 0.52;
const SHORT_WORD = 3;
/** Words of a query that are looked at; more only make the search slower. */
const WORDS_MAX = 10;

/**
 * Full-text search, then trigram similarity when no product has all the words. The words
 * come from search_normalize(), so they hold nothing but letters and digits and none of
 * them can be read as a tsquery operator.
 */
@Injectable()
export class PostgresSearchService extends SearchService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {
    super();
  }

  async searchProducts(text: string, limit: number): Promise<string[]> {
    const words = await this.words(text);
    if (!words.length) return [];
    // The last word is a prefix: the customer may still be typing it.
    const rows = (await this.dataSource.query(
      `WITH q AS (SELECT to_tsquery('english', $1) AS en, to_tsquery('simple', $1) AS ur)
       SELECT p.id FROM products p, q
        WHERE p.status = 'PUBLISHED' AND p.deleted_at IS NULL
          AND (p.search_en @@ q.en OR p.search_ur @@ q.ur)
        ORDER BY ts_rank(p.search_en, q.en) + ts_rank(p.search_ur, q.ur) DESC,
                 p.published_at DESC, p.id
        LIMIT $2`,
      [`${words.map((w) => w.word).join(' & ')}:*`, limit],
    )) as { id: string }[];
    if (rows.length) return rows.map((r) => r.id);
    return this.searchMisspelled(
      words.filter((w) => !w.common).map((w) => w.word),
      limit,
    );
  }

  /** Products whose names have something similar to every word, the most similar first. */
  private async searchMisspelled(words: string[], limit: number): Promise<string[]> {
    if (!words.length) return [];
    const similar = words.flatMap((word, i) => [
      `p.search_text %> $${i + 2}`,
      // Characters, not UTF-16 units; for Urdu and English they are the same.
      ...(word.length > SHORT_WORD
        ? []
        : [`word_similarity($${i + 2}, p.search_text) >= ${SIMILARITY_MIN_SHORT}`]),
    ]);
    const score = words.map((_, i) => `word_similarity($${i + 2}, p.search_text)`).join(' + ');
    return this.dataSource.transaction(async (manager) => {
      // `%>` can use the trigram index and compares with this setting, until the commit.
      await manager.query(`SELECT set_config('pg_trgm.word_similarity_threshold', $1, true)`, [
        String(SIMILARITY_MIN),
      ]);
      const rows = (await manager.query(
        `SELECT p.id FROM products p
          WHERE p.status = 'PUBLISHED' AND p.deleted_at IS NULL AND ${similar.join(' AND ')}
          ORDER BY ${score} DESC, p.published_at DESC, p.id
          LIMIT $1`,
        [limit, ...words],
      )) as { id: string }[];
      return rows.map((r) => r.id);
    });
  }

  async searchCategories(text: string, among: readonly string[], limit: number): Promise<string[]> {
    if (!among.length || !(await this.words(text)).length) return [];
    const rows = (await this.dataSource.query(
      `SELECT c.id
         FROM categories c
        CROSS JOIN LATERAL (
          SELECT LEAST(NULLIF(strpos(search_normalize(c.name_en), search_normalize($1)), 0),
                       NULLIF(strpos(search_normalize(c.name_ur), search_normalize($1)), 0)) AS at) m
        WHERE c.id = ANY($2::uuid[]) AND m.at IS NOT NULL
        ORDER BY m.at, c.depth, c.sort_order, c.id
        LIMIT $3`,
      [text, among, limit],
    )) as { id: string }[];
    return rows.map((r) => r.id);
  }

  async indexProducts(manager: EntityManager, productIds: readonly string[]): Promise<void> {
    if (!productIds.length) return;
    if (productIds.length > 1) {
      // In id order, like every other change to several products (InventoryService).
      await manager.query(
        `SELECT 1 FROM products WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`,
        [productIds],
      );
    }
    await manager.query(`SELECT refresh_product_search($1::uuid[])`, [productIds]);
  }

  async indexCategoryProducts(manager: EntityManager, categoryId: string): Promise<void> {
    const rows = (await manager.query(
      `SELECT p.id FROM products p
        WHERE p.deleted_at IS NULL
          AND EXISTS (
            SELECT 1 FROM categories c JOIN categories root ON c.path <@ root.path
             WHERE root.id = $1
               AND (c.id = p.primary_category_id
                    OR EXISTS (SELECT 1 FROM product_categories x
                                WHERE x.product_id = p.id AND x.category_id = c.id)))`,
      [categoryId],
    )) as { id: string }[];
    await this.indexProducts(
      manager,
      rows.map((r) => r.id),
    );
  }

  async indexValueProducts(manager: EntityManager, valueId: string): Promise<void> {
    const rows = (await manager.query(
      `SELECT product_id AS id FROM product_specifications WHERE attribute_value_id = $1
       UNION
       SELECT v.product_id FROM variant_attribute_values x
         JOIN product_variants v ON v.id = x.variant_id AND v.deleted_at IS NULL
        WHERE x.attribute_value_id = $1`,
      [valueId],
    )) as { id: string }[];
    await this.indexProducts(
      manager,
      rows.map((r) => r.id),
    );
  }

  /** Normalized; none for text like "!!". `common` marks words such as "for" and "the". */
  private async words(text: string): Promise<{ word: string; common: boolean }[]> {
    return (await this.dataSource.query(
      `SELECT word, to_tsvector('english', word) = ''::tsvector AS common
         FROM regexp_split_to_table(search_normalize($1), ' ') WITH ORDINALITY AS t(word, n)
        WHERE word <> '' ORDER BY n LIMIT ${WORDS_MAX}`,
      [text],
    )) as { word: string; common: boolean }[];
  }
}
