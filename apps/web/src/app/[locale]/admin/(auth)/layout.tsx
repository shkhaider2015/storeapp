import { AuthLayout } from '@/components/admin/auth-layout';

export default function AdminAuthLayout({ children }: { children: React.ReactNode }) {
  return <AuthLayout>{children}</AuthLayout>;
}
