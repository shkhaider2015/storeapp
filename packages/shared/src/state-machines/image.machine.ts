import { ActorType } from '../enums/actor-type';
import { ImageStatus } from '../enums/statuses';
import { defineStateMachine } from './types';

const { JOB } = ActorType;
const S = ImageStatus;

/** Image processing in the worker. A retried job carries on from PROCESSING. */
export const imageMachine = defineStateMachine<ImageStatus>({
  name: 'image',
  statuses: Object.values(ImageStatus),
  initial: [S.PENDING],
  terminal: [S.READY, S.FAILED],
  transitions: [
    { from: S.PENDING, to: S.PROCESSING, event: 'START', actors: [JOB] },
    { from: S.PROCESSING, to: S.READY, event: 'COMPLETE', actors: [JOB] },
    { from: S.PROCESSING, to: S.FAILED, event: 'FAIL', actors: [JOB] },
    // The original could not even be loaded, or no worker picked it up in time.
    { from: S.PENDING, to: S.FAILED, event: 'FAIL', actors: [JOB] },
  ],
});
