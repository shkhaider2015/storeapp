/** How a customer pays (`orders.payment_method`). */
export const PaymentMethod = { ONLINE: 'ONLINE', COD: 'COD' } as const;
export type PaymentMethod = (typeof PaymentMethod)[keyof typeof PaymentMethod];
