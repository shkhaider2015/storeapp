import type { Metadata } from 'next';
import { AntdProvider } from '@/components/common/antd-provider';

/** Staff area: plain Ant Design, never indexed or cached, no analytics (CLAUDE.md rules 22, 24). */
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AdminLayout({ children }: LayoutProps<'/[locale]/admin'>) {
  return <AntdProvider surface="admin">{children}</AntdProvider>;
}
