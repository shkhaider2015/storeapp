import { ActorType } from '../enums/actor-type';
import { MessageStatus } from '../enums/statuses';
import { defineStateMachine } from './types';

const { JOB, WEBHOOK } = ActorType;
const S = MessageStatus;

/**
 * One SMS, WhatsApp message or email. The worker sends it; delivery reports come by webhook,
 * in any order, and may even arrive before the worker has recorded the send.
 */
export const messageMachine = defineStateMachine<MessageStatus>({
  name: 'message',
  statuses: Object.values(MessageStatus),
  initial: [S.QUEUED],
  terminal: [S.DELIVERED, S.FAILED, S.UNDELIVERED],
  transitions: [
    { from: S.QUEUED, to: S.SENT, event: 'SEND', actors: [JOB, WEBHOOK] },
    { from: S.QUEUED, to: S.DELIVERED, event: 'DELIVER', actors: [JOB, WEBHOOK] },
    { from: S.QUEUED, to: S.FAILED, event: 'FAIL', actors: [JOB, WEBHOOK] },
    { from: S.QUEUED, to: S.UNDELIVERED, event: 'UNDELIVER', actors: [WEBHOOK] },
    { from: S.SENT, to: S.DELIVERED, event: 'DELIVER', actors: [WEBHOOK] },
    { from: S.SENT, to: S.FAILED, event: 'FAIL', actors: [WEBHOOK] },
    { from: S.SENT, to: S.UNDELIVERED, event: 'UNDELIVER', actors: [WEBHOOK] },
  ],
});
