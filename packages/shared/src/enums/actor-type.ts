/** Who caused a change: recorded in status_history and audit logs. */
export const ActorType = {
  STAFF: 'STAFF',
  CUSTOMER: 'CUSTOMER',
  SYSTEM: 'SYSTEM',
  WEBHOOK: 'WEBHOOK',
  JOB: 'JOB',
} as const;

export type ActorType = (typeof ActorType)[keyof typeof ActorType];
