import { CodProblem, ErrorCode, PaymentAttemptStatus } from '@storeapp/shared';
import preview from '../../../.storybook/preview';
import { OrderPaymentPanel } from './order-payment-panel';

const payable = {
  total: 830_000,
  codTotal: 835_000,
  payUntil: new Date(Date.now() + 25 * 60_000).toISOString(),
  lastAttempt: PaymentAttemptStatus.FAILED,
  canPay: true,
  canSwitchToCod: true,
};

const meta = preview.meta({
  title: 'Store/OrderPaymentPanel',
  component: OrderPaymentPanel,
  tags: ['autodocs'],
  args: {
    order: payable,
    onPay: () => undefined,
    onCheck: () => undefined,
    onSwitchToCod: () => undefined,
  },
});

export const Failed = meta.story();

export const NotKnownYet = meta.story({
  args: { order: { ...payable, lastAttempt: PaymentAttemptStatus.PENDING } },
});

export const LeftThePaymentPage = meta.story({
  args: { order: { ...payable, lastAttempt: PaymentAttemptStatus.CANCELLED } },
});

export const CodRefused = meta.story({
  args: {
    order: payable,
    error: {
      status: 409,
      code: ErrorCode.COD_NOT_AVAILABLE,
      details: [{ field: 'paymentMethod', message: CodProblem.OVER_MAX_VALUE }],
    },
  },
});

export const TimeOver = meta.story({
  args: { order: { ...payable, payUntil: null, canPay: false, canSwitchToCod: false } },
});
