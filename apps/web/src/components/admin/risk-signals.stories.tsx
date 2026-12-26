import { RiskSignal } from '@storeapp/shared';
import preview from '../../../.storybook/preview';
import { RiskSignals } from './risk-signals';

/** The risk signals of an order and its score. */
const meta = preview.meta({
  title: 'Admin/RiskSignals',
  component: RiskSignals,
  tags: ['autodocs'],
  parameters: { surface: 'admin' },
  args: { signals: [RiskSignal.WEAK_ADDRESS, RiskSignal.UNREACHABLE], score: 50 },
});

export const NeedsReview = meta.story();

export const Some = meta.story({ args: { signals: [RiskSignal.MANY_ORDERS_IP], score: 20 } });

export const None = meta.story({ args: { signals: [], score: 0 } });
