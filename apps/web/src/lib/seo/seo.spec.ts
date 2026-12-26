import { type StoreProduct } from '@/features/storefront/types';
import { pageMetadata } from './alternates';
import { breadcrumbJsonLd, productJsonLd, serializeJsonLd } from './json-ld';

process.env.WEB_BASE_URL = 'https://shop.example';

const product = {
  slug: 'linen-kurta',
  nameEn: 'Linen kurta',
  nameUr: 'لینن کرتا',
  shortDescriptionEn: 'Light </script> kurta',
  shortDescriptionUr: null,
  descriptionEn: null,
  descriptionUr: null,
  breadcrumbs: [{ id: 'c', slug: 'clothing', nameEn: 'Clothing', nameUr: 'ملبوسات' }],
  images: [
    {
      renditions: [
        { jpegUrl: 'https://cdn.example/s.jpg' },
        { jpegUrl: 'https://cdn.example/l.jpg' },
      ],
    },
  ],
  minPrice: 450_050,
  maxPrice: 450_050,
  inStock: true,
  variants: [{ sku: 'KURTA-1' }],
} as unknown as StoreProduct;

describe('pageMetadata', () => {
  it('links the page in both languages, English by default', () => {
    const metadata = pageMetadata({
      locale: 'ur',
      path: '/p/linen-kurta',
      title: 'لینن کرتا',
      siteName: 'Shop',
    });
    expect(metadata.alternates).toEqual({
      canonical: 'https://shop.example/ur/p/linen-kurta',
      languages: {
        'en-PK': 'https://shop.example/en/p/linen-kurta',
        'ur-PK': 'https://shop.example/ur/p/linen-kurta',
        'x-default': 'https://shop.example/en/p/linen-kurta',
      },
    });
    expect(metadata.openGraph).toMatchObject({ locale: 'ur_PK', alternateLocale: ['en_PK'] });
  });
});

describe('productJsonLd', () => {
  it('describes one variant as an offer in rupees', () => {
    expect(productJsonLd(product, 'ur', 'Shop')).toMatchObject({
      '@type': 'Product',
      name: 'لینن کرتا',
      category: 'ملبوسات',
      image: ['https://cdn.example/l.jpg'],
      sku: 'KURTA-1',
      offers: {
        '@type': 'Offer',
        price: '4500.50',
        priceCurrency: 'PKR',
        availability: 'https://schema.org/InStock',
        url: 'https://shop.example/ur/p/linen-kurta',
      },
    });
  });

  it('describes several variants as a price range', () => {
    const many = {
      ...product,
      maxPrice: 600_000,
      inStock: false,
      variants: [{ sku: 'A' }, { sku: 'B' }],
    } as StoreProduct;
    expect(productJsonLd(many, 'en', 'Shop').offers).toMatchObject({
      '@type': 'AggregateOffer',
      lowPrice: '4500.50',
      highPrice: '6000',
      offerCount: 2,
      availability: 'https://schema.org/OutOfStock',
    });
  });

  it('cannot close the script element it is written in', () => {
    const text = serializeJsonLd(productJsonLd(product, 'en', 'Shop'));
    expect(text).not.toContain('<');
    expect(JSON.parse(text)).toHaveProperty('description', 'Light </script> kurta');
  });
});

describe('breadcrumbJsonLd', () => {
  it('numbers the steps from the home page', () => {
    const { itemListElement } = breadcrumbJsonLd('Home', product.breadcrumbs, 'en', {
      name: 'Linen kurta',
      path: '/p/linen-kurta',
    });
    expect(itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://shop.example/en' },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Clothing',
        item: 'https://shop.example/en/c/clothing',
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: 'Linen kurta',
        item: 'https://shop.example/en/p/linen-kurta',
      },
    ]);
  });
});
