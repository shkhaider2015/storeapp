import type { INestApplication } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { StaffUserStatus } from '@storeapp/shared';
import type { Job, Queue } from 'bullmq';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { hashPassword } from '../../src/core/auth/password';
import { uuidv7 } from '../../src/core/database/uuid';
import { QueueName } from '../../src/core/queues/queue-names';
import { type StaffEmailJob } from '../../src/modules/email/services/email.service';

type TestAgent = ReturnType<typeof request.agent>;

export const API = '/api/v1';
export const TEST_PASSWORD = 'e2e-correct-horse-battery';

let counter = 0;
/** A unique email per call, so suites never collide. */
export function uniqueEmail(prefix = 'staff'): string {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter}@e2e.test`;
}

export interface StaffFixture {
  id: string;
  email: string;
  password: string;
}

/**
 * Inserts a staff user directly (test setup only; the app goes through StaffService).
 * Roles are role codes; the seed creates the system roles.
 */
export async function createStaff(
  db: DataSource,
  options: {
    roles: string[];
    status?: StaffUserStatus;
    passwordChangeRequired?: boolean;
    fullName?: string;
    email?: string;
    password?: string | null;
  },
): Promise<StaffFixture> {
  const id = uuidv7();
  const email = options.email ?? uniqueEmail();
  const password = options.password === undefined ? TEST_PASSWORD : options.password;
  await db.query(
    `INSERT INTO staff_users (id, full_name, email, password_hash, status, password_change_required, version)
     VALUES ($1, $2, $3, $4, $5, $6, 1)`,
    [
      id,
      options.fullName ?? 'E2E Staff',
      email,
      password === null ? null : await hashPassword(password),
      options.status ?? StaffUserStatus.ACTIVE,
      options.passwordChangeRequired ?? false,
    ],
  );
  for (const code of options.roles) {
    await db.query(
      `INSERT INTO staff_user_roles (staff_user_id, role_id) SELECT $1, id FROM roles WHERE code = $2`,
      [id, code],
    );
  }
  return { id, email, password: password ?? '' };
}

/** A custom role with the given permissions (test setup only). */
export async function createRole(
  db: DataSource,
  code: string,
  permissions: string[],
): Promise<string> {
  const id = uuidv7();
  await db.query(
    `INSERT INTO roles (id, code, name, is_system, version) VALUES ($1, $2, $2, false, 1)`,
    [id, code],
  );
  for (const p of permissions) {
    await db.query(`INSERT INTO role_permissions (role_id, permission_code) VALUES ($1, $2)`, [
      id,
      p,
    ]);
  }
  return id;
}

export async function roleId(db: DataSource, code: string): Promise<string> {
  const [row] = (await db.query(`SELECT id FROM roles WHERE code = $1`, [code])) as {
    id: string;
  }[];
  return row!.id;
}

/** Name=value pairs from Set-Cookie headers. */
export function cookiesOf(res: request.Response): Record<string, string> {
  const header = res.headers['set-cookie'] as unknown as string[] | undefined;
  const out: Record<string, string> = {};
  for (const line of header ?? []) {
    const [pair] = line.split(';');
    const eq = pair!.indexOf('=');
    out[pair!.slice(0, eq)] = decodeURIComponent(pair!.slice(eq + 1));
  }
  return out;
}

/** A signed-in browser: keeps cookies and sends the CSRF header on mutating requests. */
export class StaffSession {
  constructor(
    readonly agent: TestAgent,
    public csrf: string,
    readonly login: request.Response,
  ) {}

  get(path: string) {
    return this.agent.get(`${API}${path}`);
  }

  post(path: string, body?: object) {
    return this.agent.post(`${API}${path}`).set('X-CSRF-Token', this.csrf).send(body);
  }

  patch(path: string, body?: object) {
    return this.agent.patch(`${API}${path}`).set('X-CSRF-Token', this.csrf).send(body);
  }

  put(path: string, body?: object) {
    return this.agent.put(`${API}${path}`).set('X-CSRF-Token', this.csrf).send(body);
  }

  delete(path: string) {
    return this.agent.delete(`${API}${path}`).set('X-CSRF-Token', this.csrf);
  }

  /** Remembers a rotated CSRF cookie (sign-in and password change rotate it). */
  track(res: request.Response): request.Response {
    const csrf = cookiesOf(res).sa_csrf;
    if (csrf) this.csrf = csrf;
    return res;
  }
}

export async function signIn(
  app: INestApplication,
  email: string,
  password: string = TEST_PASSWORD,
): Promise<StaffSession> {
  const agent = request.agent(app.getHttpServer());
  const res = await agent.post(`${API}/auth/staff/login`).send({ email, password });
  if (res.status !== 200) {
    throw new Error(`Sign-in failed (${res.status}): ${JSON.stringify(res.body)}`);
  }
  return new StaffSession(agent, cookiesOf(res).sa_csrf!, res);
}

/** Staff emails waiting in the queue for a user (no worker runs in e2e), newest last. */
export async function queuedStaffEmails(
  app: INestApplication,
  staffUserId: string,
): Promise<Job<StaffEmailJob>[]> {
  const queue = app.get<Queue<StaffEmailJob>>(getQueueToken(QueueName.EMAIL));
  const jobs = await queue.getJobs(['waiting', 'delayed', 'prioritized']);
  return jobs
    .filter((j) => j?.data?.staffUserId === staffUserId)
    .sort((a, b) => a.timestamp - b.timestamp);
}

export async function lastStaffEmail(
  app: INestApplication,
  staffUserId: string,
): Promise<StaffEmailJob> {
  const jobs = await queuedStaffEmails(app, staffUserId);
  const job = jobs[jobs.length - 1];
  if (!job) throw new Error('No email queued for this staff user');
  return job.data;
}

/** Latest audit entries for an action (newest first). */
export async function auditEntries(
  db: DataSource,
  action: string,
  entityId?: string,
): Promise<Record<string, unknown>[]> {
  return db.query(
    `SELECT * FROM audit_logs WHERE action = $1 ${entityId ? 'AND entity_id = $2' : ''}
      ORDER BY id DESC LIMIT 20`,
    entityId ? [action, entityId] : [action],
  ) as Promise<Record<string, unknown>[]>;
}
