'use client';

import { ShoppingCartOutlined } from '@ant-design/icons';
import { useTranslations } from 'next-intl';
import { useCartQuery } from '@/features/cart/cart-api';
import { CART_PATH } from '@/features/storefront/store-paths';
import { Link } from '@/i18n/navigation';
import styles from './cart-link.module.scss';

/** To the cart, with the number of items in it. */
export function CartLink() {
  const { data } = useCartQuery();
  return <CartBadge count={data?.itemCount ?? 0} />;
}

export function CartBadge({ count }: { count: number }) {
  const t = useTranslations('store.layout');
  return (
    <Link href={CART_PATH} className={styles.link} aria-label={t('cart', { count })}>
      <ShoppingCartOutlined aria-hidden />
      {count ? <span className={styles.count}>{count}</span> : null}
    </Link>
  );
}
