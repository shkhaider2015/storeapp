import { InjectQueue } from '@nestjs/bullmq';
import { Controller, Get, Query } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { InjectDataSource } from '@nestjs/typeorm';
import type { Queue } from 'bullmq';
import { DataSource } from 'typeorm';
import { Public } from '../../../core/auth/auth.decorators';
import { DomainError } from '../../../core/http/domain-error';
import { QueueName } from '../../../core/queues/queue-names';
import { MessageLog } from '../entities/message-log.entity';
import { type StaffEmailJob } from '../../email/services/email.service';
import { type MessageValues } from '../services/message-renderer';
import { type MessageJob } from '../services/messaging.service';

/**
 * The newest message still queued for somebody, code and link included, for the browser
 * tests: they run no worker and have no phone. Registered only with NODE_ENV=test.
 */
@ApiExcludeController()
@Controller('test/messages')
export class TestMessagesController {
  constructor(
    @InjectQueue(QueueName.MESSAGING) private readonly messaging: Queue<MessageJob>,
    @InjectQueue(QueueName.EMAIL) private readonly email: Queue<MessageJob>,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  /** Token of the newest invite or password link still queued for a staff user. */
  @Get('staff-link')
  @Public()
  async staffLink(@Query('staffUserId') staffUserId: string): Promise<{ token: string }> {
    const jobs = (await this.email.getJobs(['waiting', 'delayed'])) as unknown as {
      data: Partial<StaffEmailJob>;
    }[];
    const job = jobs.find(({ data }) => data.staffUserId === staffUserId);
    if (!job?.data.token) throw DomainError.notFound('No link queued for this staff user');
    return { token: job.data.token };
  }

  @Get('last')
  @Public()
  async last(@Query('to') to: string): Promise<{ event: string; values: MessageValues }> {
    const [log] = await this.dataSource.manager.find(MessageLog, {
      where: { recipient: String(to) },
      order: { id: 'DESC' },
      take: 1,
    });
    const job = log && ((await this.messaging.getJob(log.id)) ?? (await this.email.getJob(log.id)));
    if (!job) throw DomainError.notFound('No message queued for this recipient');
    return { event: log.templateEvent, values: job.data.values };
  }
}
