import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import { type WebhookEventStatus } from './entities/webhook-event.entity';

export interface IncomingWebhookEvent {
  source: string;
  eventId: string;
  payload: unknown;
  status: WebhookEventStatus;
}

/** Makes webhooks idempotent (CLAUDE.md rule 17). */
@Injectable()
export class WebhookEventsService {
  /**
   * Records an event. False when it was received before: then do nothing. Call it in the
   * transaction that applies the event, so a failure leaves neither behind and the
   * provider's retry gets another chance.
   */
  async record(manager: EntityManager, event: IncomingWebhookEvent): Promise<boolean> {
    const rows = (await manager.query(
      `INSERT INTO webhook_events (source, event_id, status, payload_hash, processed_at)
       VALUES ($1, $2, $3, $4, CASE WHEN $3 <> 'RECEIVED' THEN now() END)
       ON CONFLICT (source, event_id) DO NOTHING
       RETURNING id`,
      [
        event.source,
        event.eventId,
        event.status,
        createHash('sha256').update(JSON.stringify(event.payload)).digest('hex'),
      ],
    )) as unknown[];
    return rows.length > 0;
  }

  /** The outcome of an event that was recorded as RECEIVED and handled later. */
  async finish(
    manager: EntityManager,
    { source, eventId }: Pick<IncomingWebhookEvent, 'source' | 'eventId'>,
    status: WebhookEventStatus,
    error: string | null = null,
  ): Promise<void> {
    await manager.query(
      `UPDATE webhook_events SET status = $3, error = $4, processed_at = now()
        WHERE source = $1 AND event_id = $2`,
      [source, eventId, status, error],
    );
  }
}
