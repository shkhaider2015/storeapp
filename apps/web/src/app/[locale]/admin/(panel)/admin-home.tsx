'use client';

import { Card, Col, Empty, Row, Typography } from 'antd';
import { useTranslations } from 'next-intl';
import { ADMIN_NAV } from '@/components/admin/admin-nav';
import { PageHeader } from '@/components/admin/page-header';
import { usePermissions } from '@/components/admin/use-permissions';
import { useMeQuery } from '@/features/auth/auth-api';
import { Link } from '@/i18n/navigation';

/** Welcome page: the sections this user can open. A dashboard replaces it in Phase 16. */
export function AdminHome() {
  const t = useTranslations('admin.home');
  const tNav = useTranslations('admin.nav');
  const tSections = useTranslations('admin.home.sections');
  const { data: me } = useMeQuery();
  const { hasAny } = usePermissions();
  const sections = ADMIN_NAV.filter((item) => item.key !== 'home' && item.any && hasAny(item.any));

  return (
    <>
      <PageHeader
        title={t('welcome', { name: me?.fullName ?? '' })}
        description={t('description')}
      />
      {sections.length === 0 ? (
        <Empty description={t('noSections')} />
      ) : (
        <Row gutter={[16, 16]}>
          {sections.map((item) => (
            <Col key={item.key} xs={24} md={12} xl={8}>
              <Link href={item.href}>
                <Card
                  hoverable
                  title={
                    <span>
                      {item.icon} {tNav(item.key)}
                    </span>
                  }
                >
                  <Typography.Text type="secondary">
                    {tSections(item.key as Exclude<typeof item.key, 'home'>)}
                  </Typography.Text>
                </Card>
              </Link>
            </Col>
          ))}
        </Row>
      )}
    </>
  );
}
