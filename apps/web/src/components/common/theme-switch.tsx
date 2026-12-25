'use client';

import { MoonOutlined, SunOutlined } from '@ant-design/icons';
import { Button, type ButtonProps, Tooltip } from 'antd';
import { useTranslations } from 'next-intl';
import { themeModeChanged } from '@/features/ui/ui-slice';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { themeCookieString } from '@/theme/theme-cookie';

/**
 * Light/dark switch: sets the cookie (so the next server render matches), flips
 * `data-theme` and updates the ui slice; no reload, no flash (docs/10 §5).
 */
export function ThemeSwitch({
  className,
  size,
}: {
  className?: string;
  size?: ButtonProps['size'];
}) {
  const t = useTranslations('common.theme');
  const dispatch = useAppDispatch();
  const mode = useAppSelector((state) => state.ui.themeMode);
  const next = mode === 'dark' ? 'light' : 'dark';
  const label = t(next === 'dark' ? 'switchToDark' : 'switchToLight');

  const toggle = () => {
    document.cookie = themeCookieString(next, window.location.protocol === 'https:');
    document.documentElement.dataset.theme = next;
    dispatch(themeModeChanged(next));
  };

  return (
    <Tooltip title={label}>
      <Button
        className={className}
        size={size}
        type="text"
        shape="circle"
        aria-label={label}
        icon={mode === 'dark' ? <SunOutlined /> : <MoonOutlined />}
        onClick={toggle}
      />
    </Tooltip>
  );
}
