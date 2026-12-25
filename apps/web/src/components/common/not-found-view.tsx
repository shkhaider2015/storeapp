import { Link } from '@/i18n/navigation';
import styles from './not-found-view.module.scss';

/** Plain, server-rendered 404 used inside a locale. */
export function NotFoundView({
  title,
  description,
  home,
}: {
  title: string;
  description: string;
  home: string;
}) {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.description}>{description}</p>
      <Link href="/" className={styles.link}>
        {home}
      </Link>
    </main>
  );
}
