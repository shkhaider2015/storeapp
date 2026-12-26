import { type Locale } from '@storeapp/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ClayCard } from '@/components/clay';
import { Breadcrumbs } from '@/components/store/breadcrumbs';
import { ProductView } from '@/components/store/product-view';
import { localName, localText } from '@/features/catalog/localized';
import { getProduct } from '@/features/storefront/server';
import { productPath, VARIANT_PARAM } from '@/features/storefront/store-paths';
import { pageMetadata } from '@/lib/seo/alternates';
import { breadcrumbJsonLd, JsonLd, productJsonLd } from '@/lib/seo/json-ld';
import { getSiteSettings } from '@/lib/settings/public-settings';
import styles from './product.module.scss';

type Props = PageProps<'/[locale]/p/[slug]'>;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: raw, slug } = await params;
  const locale = raw as Locale;
  const [product, settings] = await Promise.all([getProduct(slug), getSiteSettings()]);
  if (!product) return {};
  const picture = product.images[0];
  const largest = picture?.renditions.at(-1);
  const name = localName(product, locale);
  return pageMetadata({
    locale,
    path: productPath(slug),
    title: localText(product.seoTitleEn, product.seoTitleUr, locale) ?? name,
    description:
      localText(product.seoDescriptionEn, product.seoDescriptionUr, locale) ??
      localText(product.shortDescriptionEn, product.shortDescriptionUr, locale) ??
      undefined,
    siteName: settings.brandName[locale],
    images: largest && [
      {
        url: largest.jpegUrl,
        width: largest.width,
        height: largest.height,
        alt: localText(picture!.altEn, picture!.altUr, locale) ?? name,
      },
    ],
  });
}

/** A product with its pictures, choices, description and specifications. */
export default async function ProductPage({ params, searchParams }: Props) {
  const { locale: raw, slug } = await params;
  const locale = raw as Locale;
  const [product, settings, search, t] = await Promise.all([
    getProduct(slug),
    getSiteSettings(),
    searchParams,
    getTranslations('store'),
  ]);
  if (!product) notFound();

  const name = localName(product, locale);
  const description = localText(product.descriptionEn, product.descriptionUr, locale);
  const sku = search[VARIANT_PARAM];
  return (
    <>
      <JsonLd data={productJsonLd(product, locale, settings.brandName[locale])} />
      <JsonLd
        data={breadcrumbJsonLd(t('breadcrumbs.home'), product.breadcrumbs, locale, {
          name,
          path: productPath(slug),
        })}
      />
      <Breadcrumbs categories={product.breadcrumbs} current={name} />
      <ProductView
        key={product.id}
        product={product}
        initialSku={typeof sku === 'string' ? sku : null}
      />
      <div className={styles.more}>
        {description ? (
          <ClayCard as="section" className={styles.section} aria-labelledby="description">
            <h2 id="description" className={styles.title}>
              {t('product.description')}
            </h2>
            <p className={styles.description}>{description}</p>
          </ClayCard>
        ) : null}
        {product.specifications.length ? (
          <ClayCard as="section" className={styles.section} aria-labelledby="specifications">
            <h2 id="specifications" className={styles.title}>
              {t('product.specifications')}
            </h2>
            <dl className={styles.specifications}>
              {product.specifications.map(({ code, unit, values, ...labels }) => (
                <div key={code}>
                  <dt>{localName(labels, locale)}</dt>
                  <dd>
                    <bdi>
                      {values
                        .map((v) => localText(v.en, v.ur, locale))
                        .join(t('product.listSeparator'))}
                      {unit ? ` ${unit}` : null}
                    </bdi>
                  </dd>
                </div>
              ))}
            </dl>
          </ClayCard>
        ) : null}
      </div>
    </>
  );
}
