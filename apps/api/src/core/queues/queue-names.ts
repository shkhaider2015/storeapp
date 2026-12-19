/** BullMQ queues (docs/05-api.md "Background queues"). Processors arrive with their features. */
export const QueueName = {
  MESSAGING: 'messaging',
  EMAIL: 'email',
  IMAGES: 'images',
  COURIER_BOOKING: 'courier-booking',
  COURIER_TRACKING: 'courier-tracking',
  COURIER_CITY_SYNC: 'courier-city-sync',
  PAYMENTS: 'payments',
  RESERVATIONS: 'reservations',
  REVALIDATE: 'revalidate',
  MAINTENANCE: 'maintenance',
  IMPORTS: 'imports',
  DOCUMENTS: 'documents',
} as const;

export type QueueName = (typeof QueueName)[keyof typeof QueueName];

export const ALL_QUEUES = Object.values(QueueName);
