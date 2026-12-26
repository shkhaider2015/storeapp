import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { uuidv7 } from '../../../core/database/uuid';
import { QueueName } from '../../../core/queues/queue-names';
import { type StaffEmailTemplate } from '../../../i18n/staff-emails';

/** An email to a staff user. The worker loads their address, name and language by id. */
export interface StaffEmailJob {
  /** Id of its `message_logs` row, which the worker adds. */
  messageId: string;
  template: StaffEmailTemplate;
  staffUserId: string;
  /**
   * The single-use link token. Only its hash is in the database, so the job carries it
   * to the worker; the job is deleted as soon as it completes.
   */
  token: string;
}

/**
 * Queues emails for the worker (the HTTP process never sends inline). Jobs that carry a
 * link token are removed on completion and kept for one day at most after failing.
 */
@Injectable()
export class EmailService {
  constructor(@InjectQueue(QueueName.EMAIL) private readonly queue: Queue) {}

  async sendStaffEmail(email: Omit<StaffEmailJob, 'messageId'>): Promise<void> {
    const job: StaffEmailJob = { ...email, messageId: uuidv7() };
    await this.queue.add(job.template, job, {
      attempts: 5,
      removeOnComplete: true,
      removeOnFail: { age: 24 * 3600 },
    });
  }
}
