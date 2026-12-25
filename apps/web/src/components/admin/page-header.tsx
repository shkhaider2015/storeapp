import { Typography } from 'antd';
import { type ReactNode } from 'react';
import styles from './page-header.module.scss';

/** Admin page title with optional description and actions. */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className={styles.header}>
      <div>
        <Typography.Title level={2} className={styles.title}>
          {title}
        </Typography.Title>
        {description ? (
          <Typography.Paragraph type="secondary" className={styles.description}>
            {description}
          </Typography.Paragraph>
        ) : null}
      </div>
      {actions ? <div className={styles.actions}>{actions}</div> : null}
    </div>
  );
}
