import type { NestExpressApplication } from '@nestjs/platform-express';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ActorType, defineStateMachine, ErrorCode, StatusEntityType } from '@storeapp/shared';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { DomainError } from '../src/core/http/domain-error';
import {
  StateMachineService,
  type StatusChangedEvent,
} from '../src/core/state-machine/state-machine.service';
import { TransactionService } from '../src/core/state-machine/transaction.service';
import { createTestApp } from './support/create-test-app';

const machine = defineStateMachine<'NEW' | 'OPEN' | 'DONE'>({
  name: 'e2e-record',
  statuses: ['NEW', 'OPEN', 'DONE'],
  initial: ['NEW'],
  terminal: ['DONE'],
  transitions: [
    { from: 'NEW', to: 'OPEN', event: 'OPEN', actors: [ActorType.STAFF] },
    { from: 'OPEN', to: 'DONE', event: 'FINISH', actors: [ActorType.STAFF, ActorType.JOB] },
  ],
});

const STAFF = { type: ActorType.STAFF, id: randomUUID() };

describe('StateMachineService (e2e, real Postgres)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let tx: TransactionService;
  let machines: StateMachineService;
  const published: StatusChangedEvent[] = [];

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
    tx = app.get(TransactionService);
    machines = app.get(StateMachineService);
    const emitter = app.get(EventEmitter2);
    emitter.on('status.changed.e2e-record', (e: StatusChangedEvent) => published.push(e));
  });
  afterAll(() => app.close());
  beforeEach(() => {
    published.length = 0;
  });

  async function newRecord(status = 'NEW', version = 1): Promise<string> {
    const id = randomUUID();
    await db.query('INSERT INTO e2e_machine_records (id, status, version) VALUES ($1, $2, $3)', [
      id,
      status,
      version,
    ]);
    return id;
  }

  const move = (id: string, from: 'NEW' | 'OPEN' | 'DONE', event: string, extra: object = {}) =>
    tx.run((t) =>
      machines.transition(t, {
        machine,
        entityType: StatusEntityType.ORDER,
        target: { table: 'e2e_machine_records', id },
        from,
        event,
        actor: STAFF,
        orderId: id,
        note: 'e2e',
        ...extra,
      }),
    );

  async function errorOf(p: Promise<unknown>): Promise<DomainError> {
    try {
      await p;
    } catch (e) {
      return e as DomainError;
    }
    throw new Error('expected an error');
  }

  it('changes the status, bumps the version, writes history and publishes after commit', async () => {
    const id = await newRecord();
    await expect(move(id, 'NEW', 'OPEN')).resolves.toEqual({ from: 'NEW', to: 'OPEN' });

    const [row] = await db.query('SELECT status, version FROM e2e_machine_records WHERE id = $1', [
      id,
    ]);
    expect(row).toEqual({ status: 'OPEN', version: 2 });

    const history = await db.query('SELECT * FROM status_history WHERE entity_id = $1', [id]);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      entity_type: 'ORDER',
      field: 'status',
      from_status: 'NEW',
      to_status: 'OPEN',
      event: 'OPEN',
      actor_type: 'STAFF',
      actor_id: STAFF.id,
      note: 'e2e',
      order_id: id,
    });
    expect(published.map((e) => [e.entityId, e.from, e.to])).toEqual([[id, 'NEW', 'OPEN']]);

    // The raw status UPDATE bypasses the entity subscriber, so the service audits it.
    const audit = await db.query('SELECT * FROM audit_logs WHERE entity_id = $1', [id]);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      action: 'order.status_change',
      entity_type: 'order',
      actor_type: 'STAFF',
      actor_id: STAFF.id,
      diff: { status: { before: 'NEW', after: 'OPEN' } },
      metadata: { event: 'OPEN', orderId: id },
    });
  });

  it('rejects transitions the table does not allow', async () => {
    const id = await newRecord();
    const err = await errorOf(move(id, 'NEW', 'FINISH'));
    expect(err.code).toBe(ErrorCode.INVALID_STATUS_TRANSITION);
  });

  it('rejects actors the transition does not allow', async () => {
    const id = await newRecord();
    const err = await errorOf(
      tx.run((t) =>
        machines.transition(t, {
          machine,
          entityType: StatusEntityType.ORDER,
          target: { table: 'e2e_machine_records', id },
          from: 'NEW',
          event: 'OPEN',
          actor: { type: ActorType.CUSTOMER },
        }),
      ),
    );
    expect(err.code).toBe(ErrorCode.STATUS_ACTOR_NOT_ALLOWED);
  });

  it('fails when the status changed since it was loaded, and writes nothing', async () => {
    const id = await newRecord('OPEN');
    const err = await errorOf(move(id, 'NEW', 'OPEN'));
    expect(err.code).toBe(ErrorCode.STATUS_CHANGED_CONCURRENTLY);
    expect(await db.query('SELECT 1 FROM status_history WHERE entity_id = $1', [id])).toHaveLength(
      0,
    );
    expect(published).toHaveLength(0);
  });

  it('fails with VERSION_CONFLICT when the expected version is stale', async () => {
    const id = await newRecord('NEW', 5);
    const err = await errorOf(
      move(id, 'NEW', 'OPEN', { target: { table: 'e2e_machine_records', id, expectedVersion: 4 } }),
    );
    expect(err.code).toBe(ErrorCode.VERSION_CONFLICT);
  });

  it('lets exactly one of two concurrent identical transitions win', async () => {
    const id = await newRecord();
    const results = await Promise.allSettled([move(id, 'NEW', 'OPEN'), move(id, 'NEW', 'OPEN')]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await db.query('SELECT 1 FROM status_history WHERE entity_id = $1', [id])).toHaveLength(
      1,
    );
  });

  it('publishes nothing and keeps nothing when the transaction rolls back', async () => {
    const id = await newRecord();
    await expect(
      tx.run(async (t) => {
        await machines.transition(t, {
          machine,
          entityType: StatusEntityType.ORDER,
          target: { table: 'e2e_machine_records', id },
          from: 'NEW',
          event: 'OPEN',
          actor: STAFF,
        });
        throw new Error('later step failed');
      }),
    ).rejects.toThrow('later step failed');
    const [row] = await db.query('SELECT status FROM e2e_machine_records WHERE id = $1', [id]);
    expect(row.status).toBe('NEW');
    expect(await db.query('SELECT 1 FROM audit_logs WHERE entity_id = $1', [id])).toHaveLength(0);
    expect(await db.query('SELECT 1 FROM status_history WHERE entity_id = $1', [id])).toHaveLength(
      0,
    );
    expect(published).toHaveLength(0);
  });

  it('runs as a role that cannot change or delete history (append-only)', async () => {
    const id = await newRecord();
    await move(id, 'NEW', 'OPEN');
    await expect(
      db.query('UPDATE status_history SET note = $1 WHERE entity_id = $2', ['x', id]),
    ).rejects.toThrow(/permission denied/);
    await expect(db.query('DELETE FROM status_history WHERE entity_id = $1', [id])).rejects.toThrow(
      /permission denied/,
    );
  });
});
