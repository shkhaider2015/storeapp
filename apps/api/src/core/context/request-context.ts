import { AuditActorType } from '@storeapp/shared';
import type { ClsService, ClsStore } from 'nestjs-cls';

export interface ContextActor {
  type: AuditActorType;
  /** Staff or customer id; absent for guests, the system, webhooks and jobs. */
  id?: string;
  /** Staff role codes at the time of the action. */
  roles?: string[];
}

/** Values kept for the duration of a request or job (nestjs-cls). */
export interface RequestContextStore extends ClsStore {
  actor?: ContextActor;
  ip?: string;
  userAgent?: string;
}

const SYSTEM: ContextActor = { type: AuditActorType.SYSTEM };

/** The current actor: set by auth (Phase 3), GUEST for anonymous requests, SYSTEM outside any context. */
export function currentActor(cls: ClsService<RequestContextStore>): ContextActor {
  return (cls.isActive() && cls.get('actor')) || SYSTEM;
}

/** Runs work (a queue job, a scheduled task) in its own context with a non-HTTP actor. */
export function runWithActor<T>(
  cls: ClsService<RequestContextStore>,
  actor: ContextActor,
  work: () => Promise<T>,
): Promise<T> {
  return cls.run(async () => {
    cls.set('actor', actor);
    return work();
  });
}
