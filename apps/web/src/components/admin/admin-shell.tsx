'use client';

import { DownOutlined, KeyOutlined, LogoutOutlined, UserOutlined } from '@ant-design/icons';
import { type Locale } from '@storeapp/shared';
import { Button, Dropdown, Layout, Menu, type MenuProps, Result, Spin, Typography } from 'antd';
import { usePathname as useFullPathname } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { LocaleSwitch } from '@/components/common/locale-switch';
import { useBrandName } from '@/components/common/site-settings';
import { ThemeSwitch } from '@/components/common/theme-switch';
import { useLogoutMutation, useMeQuery } from '@/features/auth/auth-api';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { clearSessionHint, loginPath } from '@/lib/admin-paths';
import { useAppSelector } from '@/store/hooks';
import { activeSection, ADMIN_NAV } from './admin-nav';
import styles from './admin-shell.module.scss';
import { usePermissions } from './use-permissions';

const CHANGE_PASSWORD = '/admin/change-password';

/** Leaves the admin with a full page load, so nothing from this session stays in memory. */
function leaveTo(url: string) {
  clearSessionHint();
  window.location.replace(url);
}

/**
 * Signed-in admin frame: permission-aware menu, header with the user menu, language and
 * theme switches. Sends the user to sign in when the session is gone, and to change their
 * password first when an admin set a temporary one.
 */
export function AdminShell({ children }: { children: ReactNode }) {
  const t = useTranslations('admin.shell');
  const tNav = useTranslations('admin.nav');
  const locale = useLocale() as Locale;
  const brand = useBrandName();
  const path = usePathname();
  const fullPath = useFullPathname();
  const router = useRouter();
  const sessionEnded = useAppSelector((state) => state.auth.sessionEnded);
  const { data: me, error, isLoading, refetch } = useMeQuery();
  const [logout, { isLoading: loggingOut }] = useLogoutMutation();
  const { hasAny } = usePermissions();
  const [collapsed, setCollapsed] = useState(false);
  const [narrow, setNarrow] = useState(false);

  const signedOut = sessionEnded || (error && 'status' in error && error.status === 401);
  const mustChangePassword = Boolean(me?.passwordChangeRequired) && path !== CHANGE_PASSWORD;

  useEffect(() => {
    if (!signedOut) return;
    const here = `${fullPath}${window.location.search}`;
    leaveTo(loginPath(locale, here));
  }, [signedOut, fullPath, locale]);

  useEffect(() => {
    if (mustChangePassword) router.replace(CHANGE_PASSWORD);
  }, [mustChangePassword, router]);

  const menuItems = useMemo<MenuProps['items']>(() => {
    if (!me || me.passwordChangeRequired) return [];
    return ADMIN_NAV.filter((item) => !item.any || hasAny(item.any)).map((item) => ({
      key: item.key,
      icon: item.icon,
      label: <Link href={item.href}>{tNav(item.key)}</Link>,
    }));
  }, [me, hasAny, tNav]);

  if (error && !signedOut) {
    return (
      <Result
        status="error"
        title={t('loadFailed')}
        extra={
          <Button type="primary" onClick={() => void refetch()}>
            {t('retry')}
          </Button>
        }
      />
    );
  }

  if (!me || signedOut || isLoading || mustChangePassword) {
    return (
      <div className={styles.loading}>
        <Spin size="large" description={t('loading')} />
      </div>
    );
  }

  const signOut = async () => {
    await logout()
      .unwrap()
      .catch(() => undefined);
    leaveTo(loginPath(locale));
  };

  const userMenu: MenuProps = {
    items: [
      {
        key: 'change-password',
        icon: <KeyOutlined />,
        label: <Link href={CHANGE_PASSWORD}>{t('changePassword')}</Link>,
      },
      { type: 'divider' },
      {
        key: 'logout',
        icon: <LogoutOutlined />,
        label: t('signOut'),
        disabled: loggingOut,
        onClick: () => void signOut(),
      },
    ],
  };

  const section = activeSection(path);

  return (
    <Layout className={styles.shell}>
      <Layout.Sider
        theme="light"
        breakpoint="lg"
        collapsedWidth={0}
        collapsed={collapsed}
        onCollapse={setCollapsed}
        onBreakpoint={setNarrow}
        // In the header, which leaves room for it: below, it covers the page's title.
        zeroWidthTriggerStyle={{ insetBlockStart: 20 }}
        className={styles.sider}
        width={232}
      >
        <div className={styles.brand}>
          <Link href="/admin" className={styles.brandLink}>
            {brand}
          </Link>
        </div>
        <nav aria-label={t('menuLabel')}>
          <Menu mode="inline" selectedKeys={section ? [section] : []} items={menuItems} />
        </nav>
      </Layout.Sider>
      <Layout>
        <Layout.Header
          className={[styles.header, narrow && styles.withTrigger].filter(Boolean).join(' ')}
        >
          <Typography.Text type="secondary" className={styles.area}>
            {t('area')}
          </Typography.Text>
          <div className={styles.actions}>
            <LocaleSwitch />
            <ThemeSwitch />
            <Dropdown menu={userMenu} trigger={['click']}>
              <Button
                type="text"
                icon={<UserOutlined />}
                aria-label={t('userMenu', { name: me.fullName })}
              >
                <span className={styles.userName}>{me.fullName}</span>
                <DownOutlined />
              </Button>
            </Dropdown>
          </div>
        </Layout.Header>
        <Layout.Content className={styles.content}>
          <main id="main">{children}</main>
        </Layout.Content>
      </Layout>
    </Layout>
  );
}
