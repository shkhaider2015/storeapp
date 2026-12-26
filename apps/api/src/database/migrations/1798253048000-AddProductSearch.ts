import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Storefront search (docs/01-architecture.md §8): full-text columns for both languages and
 * a plain-text one for misspelled words, filled by refresh_product_search().
 */
export class AddProductSearch1798253048000 implements MigrationInterface {
  name = 'AddProductSearch1798253048000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Trigram similarity. Trusted extension: the database owner may create it.
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS pg_trgm`);
    await queryRunner.query(`
            ALTER TABLE "products"
            ADD "search_en" tsvector,
            ADD "search_ur" tsvector,
            ADD "search_text" text
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_products_search_en" ON "products" USING gin ("search_en")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_products_search_ur" ON "products" USING gin ("search_ur")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_products_search_text" ON "products" USING gin ("search_text" gin_trgm_ops)
        `);

    // Text as it is indexed and searched: lower case, one form for letters typed with an
    // Arabic or an Urdu keyboard (ي/ی, ك/ک, ه/ہ, أ/ا …), Western digits, no diacritics, and
    // a space for everything that is not a letter or a digit.
    await queryRunner.query(`
            CREATE FUNCTION search_normalize(input text) RETURNS text
            LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
              SELECT btrim(regexp_replace(regexp_replace(
                translate(
                  lower(normalize(input, NFKC)),
                  U&'\\064A\\0649\\0626\\0643\\0647\\0629\\06C0\\06C2\\06D5\\0623\\0625\\0622\\0671\\0624'
                    || U&'\\06F0\\06F1\\06F2\\06F3\\06F4\\06F5\\06F6\\06F7\\06F8\\06F9'
                    || U&'\\0660\\0661\\0662\\0663\\0664\\0665\\0666\\0667\\0668\\0669',
                  U&'\\06CC\\06CC\\06CC\\06A9\\06C1\\06C1\\06C1\\06C1\\06C1\\0627\\0627\\0627\\0627\\0648'
                    || '01234567890123456789'),
                U&'[\\0610-\\061A\\0640\\064B-\\065F\\0670\\06D6-\\06ED]', '', 'g'),
                U&'[\\0001-\\002F\\003A-\\0040\\005B-\\0060\\007B-\\00BF\\00D7\\00F7\\060C\\061B\\061F\\066A-\\066D\\06D4\\2000-\\206F\\3000]+',
                ' ', 'g'))
            $$
        `);

    // Weights: A name, B categories and SKUs, C short description and attribute values,
    // D text specifications. Only what customers can see counts.
    await queryRunner.query(`
            CREATE FUNCTION refresh_product_search(product_ids uuid[]) RETURNS void
            LANGUAGE sql AS $$
              UPDATE products p
                 SET search_en =
                       setweight(to_tsvector('english', search_normalize(p.name_en)), 'A')
                       || setweight(to_tsvector('english', search_normalize(
                            concat_ws(' ', c.names_en, v.skus))), 'B')
                       || setweight(to_tsvector('english', search_normalize(
                            concat_ws(' ', p.short_description_en, l.labels_en))), 'C')
                       || setweight(to_tsvector('english', search_normalize(
                            concat_ws(' ', s.texts_en))), 'D'),
                     search_ur =
                       setweight(to_tsvector('simple', search_normalize(
                            concat_ws(' ', p.name_ur))), 'A')
                       || setweight(to_tsvector('simple', search_normalize(
                            concat_ws(' ', c.names_ur))), 'B')
                       || setweight(to_tsvector('simple', search_normalize(
                            concat_ws(' ', p.short_description_ur, l.labels_ur))), 'C')
                       || setweight(to_tsvector('simple', search_normalize(
                            concat_ws(' ', s.texts_ur))), 'D'),
                     search_text = search_normalize(
                       concat_ws(' ', p.name_en, p.name_ur, c.names_en, c.names_ur))
                FROM unnest(product_ids) AS wanted(id)
               CROSS JOIN LATERAL (
                 SELECT string_agg(a.name_en, ' ') AS names_en,
                        string_agg(a.name_ur, ' ') AS names_ur
                   FROM categories a
                  WHERE a.deleted_at IS NULL
                    AND EXISTS (
                      SELECT 1 FROM categories d
                       WHERE d.path <@ a.path
                         AND (d.id = (SELECT primary_category_id FROM products WHERE id = wanted.id)
                              OR d.id IN (SELECT category_id FROM product_categories
                                           WHERE product_id = wanted.id)))) c
               CROSS JOIN LATERAL (
                 SELECT string_agg(sku, ' ') AS skus
                   FROM product_variants
                  WHERE product_id = wanted.id AND status = 'ACTIVE' AND deleted_at IS NULL) v
               CROSS JOIN LATERAL (
                 SELECT string_agg(av.label_en, ' ') AS labels_en,
                        string_agg(av.label_ur, ' ') AS labels_ur
                   FROM attribute_values av
                  WHERE av.id IN (
                    SELECT x.attribute_value_id
                      FROM variant_attribute_values x
                      JOIN product_variants pv ON pv.id = x.variant_id
                     WHERE pv.product_id = wanted.id AND pv.status = 'ACTIVE'
                       AND pv.deleted_at IS NULL
                    UNION
                    SELECT attribute_value_id FROM product_specifications
                     WHERE product_id = wanted.id)) l
               CROSS JOIN LATERAL (
                 SELECT string_agg(text_en, ' ') AS texts_en, string_agg(text_ur, ' ') AS texts_ur
                   FROM product_specifications WHERE product_id = wanted.id) s
               WHERE p.id = wanted.id
            $$
        `);
    await queryRunner.query(
      `SELECT refresh_product_search(ARRAY(SELECT id FROM products WHERE deleted_at IS NULL))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP FUNCTION refresh_product_search(uuid[])`);
    await queryRunner.query(`DROP FUNCTION search_normalize(text)`);
    await queryRunner.query(`DROP INDEX "public"."ix_products_search_text"`);
    await queryRunner.query(`DROP INDEX "public"."ix_products_search_ur"`);
    await queryRunner.query(`DROP INDEX "public"."ix_products_search_en"`);
    await queryRunner.query(`
            ALTER TABLE "products"
            DROP COLUMN "search_text",
            DROP COLUMN "search_ur",
            DROP COLUMN "search_en"
        `);
    // pg_trgm stays: dropping an extension could take other objects with it.
  }
}
