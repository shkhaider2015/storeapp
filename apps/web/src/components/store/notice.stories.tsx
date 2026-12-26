import { ErrorCode } from '@storeapp/shared';
import { useTranslations } from 'next-intl';
import layout from '../../../.storybook/story-layout.module.scss';
import preview from '../../../.storybook/preview';
import { ErrorNotice } from './error-notice';
import { Notice } from './notice';

const meta = preview.meta({
  title: 'Store/Notice',
  component: Notice,
  tags: ['autodocs'],
  args: { tone: 'info' },
  argTypes: { tone: { control: 'inline-radio', options: ['info', 'success', 'error'] } },
  render: function Render(args) {
    const t = useTranslations('store.auth.checkEmail');
    return (
      <Notice {...args} title={t('title')}>
        {t('reset', { minutes: 60 })}
      </Notice>
    );
  },
});

export const Info = meta.story();

export const Success = meta.story({ args: { tone: 'success' } });

/** Failed requests: the translated error code, the reference, or how long to wait. */
export const Errors = meta.story({
  render: () => (
    <div className={layout.grid}>
      <ErrorNotice
        error={{
          status: 401,
          code: ErrorCode.INVALID_CREDENTIALS,
          details: [],
          requestId: 'req-1',
        }}
      />
      <ErrorNotice
        error={{
          status: 429,
          code: ErrorCode.OTP_RATE_LIMITED,
          details: [{ field: 'retryAfterSeconds', message: '42' }],
        }}
      />
    </div>
  ),
});
