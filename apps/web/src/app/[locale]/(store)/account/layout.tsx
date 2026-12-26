import { AccountShell } from '@/components/store/account-shell';

export default function AccountLayout({ children }: LayoutProps<'/[locale]/account'>) {
  return <AccountShell>{children}</AccountShell>;
}
