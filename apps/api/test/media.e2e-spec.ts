import { getQueueToken } from '@nestjs/bullmq';
import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ErrorCode, ImageLimits, ImagePurpose, Permission, SystemRole } from '@storeapp/shared';
import type { Queue } from 'bullmq';
import sharp from 'sharp';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { QueueName } from '../src/core/queues/queue-names';
import { type ImageDto } from '../src/modules/media/dto/image.dto';
import { IMAGE_REFERENCES } from '../src/modules/media/services/image-references';
import { ImageProcessingService } from '../src/modules/media/services/image-processing.service';
import { MockStorageService } from '../src/modules/storage/providers/mock/mock-storage.service';
import { WorkerModule } from '../src/worker.module';
import { createTestApp } from './support/create-test-app';
import {
  API,
  auditEntries,
  createRole,
  createStaff,
  signIn,
  type StaffSession,
} from './support/staff';

const UNKNOWN_ID = '01890000-0000-7000-8000-000000000000';

const png = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: { r: 40, g: 90, b: 160 } } })
    .png()
    .toBuffer();

/** A phone photo: stored 1800 x 1200 lying on its side, with a camera name in its EXIF. */
const phonePhoto = () =>
  sharp({
    create: { width: 1800, height: 1200, channels: 3, background: { r: 200, g: 60, b: 40 } },
  })
    .withExif({ IFD0: { Make: 'SecretCam' } })
    .withMetadata({ orientation: 6 })
    .jpeg()
    .toBuffer();

/** The api and the worker together, sharing the in-memory storage and the test Redis. */
describe('Images (e2e)', () => {
  let app: NestExpressApplication;
  let worker: INestApplication;
  let db: DataSource;
  let processing: ImageProcessingService;
  let admin: StaffSession;
  let superAdmin: StaffSession;
  const storage = new MockStorageService();
  let counter = 0;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
    admin = await signIn(app, (await createStaff(db, { roles: [SystemRole.ADMIN] })).email);
    superAdmin = await signIn(
      app,
      (await createStaff(db, { roles: [SystemRole.SUPER_ADMIN] })).email,
    );
    const moduleRef = await Test.createTestingModule({ imports: [WorkerModule] }).compile();
    worker = moduleRef.createNestApplication({ bufferLogs: true });
    await worker.init();
    processing = worker.get(ImageProcessingService);
  });
  afterAll(async () => {
    await worker.close();
    await app.close();
  });

  const upload = (
    file: Buffer,
    { purpose = ImagePurpose.CATEGORY as string, session = admin, name = 'photo.jpg' } = {},
  ) =>
    session.agent
      .post(`${API}/admin/uploads/images`)
      .set('X-CSRF-Token', session.csrf)
      .field('purpose', purpose)
      .attach('file', file, name);

  async function uploaded(file: Buffer, options?: Parameters<typeof upload>[1]): Promise<ImageDto> {
    return (await upload(file, options).expect(201)).body.data as ImageDto;
  }

  async function until<T>(read: () => Promise<T>, done: (value: T) => boolean): Promise<T> {
    for (let i = 0; i < 150; i += 1) {
      const value = await read();
      if (done(value)) return value;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error('Timed out');
  }

  const settled = (id: string) =>
    until(
      async () => (await admin.get(`/admin/images/${id}`).expect(200)).body.data as ImageDto,
      (image) => image.status === 'READY' || image.status === 'FAILED',
    );

  const rowCount = async (id: string) =>
    ((await db.query(`SELECT 1 FROM images WHERE id = $1`, [id])) as unknown[]).length;

  const purged = (id: string) =>
    until(
      () => rowCount(id),
      (count) => count === 0,
    );

  async function category(extra: object = {}) {
    counter += 1;
    const res = await admin
      .post('/admin/categories', {
        slug: `img-${Date.now().toString(36)}-${counter}`,
        nameEn: 'With image',
        ...extra,
      })
      .expect(201);
    return res.body.data as { id: string; version: number; image: ImageDto | null };
  }

  it('turns a rotated phone photo into upright, metadata-free sizes', async () => {
    const image = await uploaded(await phonePhoto());
    expect(image).toMatchObject({
      purpose: 'CATEGORY',
      status: 'PENDING',
      width: 1200,
      height: 1800,
      renditions: [],
      blurDataUrl: null,
    });

    const ready = await settled(image.id);
    expect(ready.status).toBe('READY');
    expect(ready.blurDataUrl).toMatch(/^data:image\/webp;base64,/);
    // 1200 px wide: no 1600 px size.
    expect(ready.renditions.map((r) => [r.name, r.width, r.height])).toEqual([
      ['thumb', 160, 240],
      ['small', 480, 720],
      ['medium', 960, 1440],
    ]);
    for (const rendition of ready.renditions) {
      for (const [url, type, format] of [
        [rendition.webpUrl, 'image/webp', 'webp'],
        [rendition.jpegUrl, 'image/jpeg', 'jpeg'],
      ] as const) {
        const key = new URL(url).pathname.slice(1);
        expect(key).toMatch(new RegExp(`^img/${image.id}/${rendition.name}-[0-9a-f]{16}\\.`));
        const file = storage.find('public', key)!;
        expect(file).toMatchObject({
          contentType: type,
          cacheControl: 'public, max-age=31536000, immutable',
        });
        const metadata = await sharp(file.body).metadata();
        expect(metadata).toMatchObject({
          format,
          width: rendition.width,
          height: rendition.height,
        });
        expect(metadata.exif).toBeUndefined();
        expect(metadata.orientation).toBeUndefined();
      }
    }
    // The original stays private and unchanged.
    expect(await storage.list('private', `originals/${image.id}`)).toHaveLength(1);
    expect(await storage.list('public', `originals/`)).toHaveLength(0);

    const history = (await db.query(
      `SELECT to_status, actor_type FROM status_history WHERE entity_type = 'IMAGE' AND entity_id = $1 ORDER BY id`,
      [image.id],
    )) as unknown[];
    expect(history).toEqual([
      { to_status: 'PROCESSING', actor_type: 'JOB' },
      { to_status: 'READY', actor_type: 'JOB' },
    ]);
    expect(await auditEntries(db, 'image.create', image.id)).toHaveLength(1);
    // Running the job again changes nothing.
    expect(await processing.process(image.id)).toBe(false);
  });

  it('checks the file by content, size and dimensions', async () => {
    const svg = await upload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')).expect(400);
    expect(svg.body.error.code).toBe(ErrorCode.IMAGE_TYPE_UNSUPPORTED);
    const small = await upload(await png(599, 300)).expect(400);
    expect(small.body.error.code).toBe(ErrorCode.IMAGE_DIMENSIONS_INVALID);
    const large = await upload(Buffer.alloc(ImageLimits.BYTES_MAX + 1)).expect(413);
    expect(large.body.error.code).toBe(ErrorCode.PAYLOAD_TOO_LARGE);
    const missing = await admin.agent
      .post(`${API}/admin/uploads/images`)
      .set('X-CSRF-Token', admin.csrf)
      .field('purpose', 'CATEGORY')
      .expect(400);
    expect(missing.body.error).toMatchObject({
      code: ErrorCode.VALIDATION_FAILED,
      details: [{ field: 'file' }],
    });
    for (const purpose of ['RETURN_EVIDENCE', 'OTHER']) {
      const res = await upload(await png(600, 600), { purpose }).expect(400);
      expect(res.body.error.details[0].field).toBe('purpose');
    }
  });

  it('marks a damaged file as failed, and categories refuse it', async () => {
    const photo = await phonePhoto();
    const image = await uploaded(photo.subarray(0, Math.floor(photo.length / 2)));
    expect(await settled(image.id)).toMatchObject({ status: 'FAILED', renditions: [] });
    const res = await admin
      .post('/admin/categories', { slug: 'failed-image', nameEn: 'X', imageId: image.id })
      .expect(400);
    expect(res.body.error).toMatchObject({
      code: ErrorCode.VALIDATION_FAILED,
      details: [{ field: 'imageId' }],
    });
  });

  it('needs the permission of the purpose', async () => {
    const file = await png(600, 600);
    await request(app.getHttpServer()).post(`${API}/admin/uploads/images`).expect(401);
    await request(app.getHttpServer()).get(`${API}/admin/images/${UNKNOWN_ID}`).expect(401);

    counter += 1;
    const code = `E2E_CONTENT_${counter}_${Date.now()}`;
    await createRole(db, code, [Permission.CONTENT_MANAGE]);
    const editor = await signIn(app, (await createStaff(db, { roles: [code] })).email);
    await upload(file, { session: editor, purpose: 'BANNER' }).expect(201);
    const denied = await upload(file, { session: editor, purpose: 'CATEGORY' }).expect(403);
    expect(denied.body.error.code).toBe(ErrorCode.FORBIDDEN);
    // Logos are the SUPER_ADMIN's.
    await upload(file, { purpose: 'BRAND' }).expect(403);

    const picker = await signIn(app, (await createStaff(db, { roles: [SystemRole.PICKER] })).email);
    await upload(file, { session: picker }).expect(403);
    await admin.get(`/admin/images/${UNKNOWN_ID}`).expect(404);
  });

  it('shows a category with its image, and deletes the image it replaces', async () => {
    const first = await uploaded(await png(1000, 700));
    const second = await uploaded(await png(800, 800));
    // It may be used before it is processed.
    const created = await category({ imageId: first.id });
    expect(created.image?.id).toBe(first.id);
    await settled(first.id);
    const list = await admin.get('/admin/categories').expect(200);
    const listed = (list.body.data as (typeof created)[]).find((c) => c.id === created.id)!;
    expect(listed.image).toMatchObject({ status: 'READY' });

    const replaced = await admin
      .patch(`/admin/categories/${created.id}`, { version: created.version, imageId: second.id })
      .expect(200);
    expect(replaced.body.data.image.id).toBe(second.id);
    await admin.get(`/admin/images/${first.id}`).expect(404);
    await purged(first.id);
    expect(await storage.list('public', `img/${first.id}/`)).toEqual([]);
    expect(await storage.list('private', `originals/${first.id}`)).toEqual([]);
    expect(await auditEntries(db, 'image.soft_delete', first.id)).toHaveLength(1);

    // An edit that doesn't mention the image keeps it; null removes it.
    const renamed = await admin
      .patch(`/admin/categories/${created.id}`, {
        version: replaced.body.data.version,
        nameEn: 'Renamed',
      })
      .expect(200);
    expect(renamed.body.data.image.id).toBe(second.id);
    const cleared = await admin
      .patch(`/admin/categories/${created.id}`, {
        version: renamed.body.data.version,
        imageId: null,
      })
      .expect(200);
    expect(cleared.body.data.image).toBeNull();
    await purged(second.id);
  });

  it('keeps an image that something else still uses, and deletes it with its last user', async () => {
    const image = await uploaded(await png(600, 600));
    const one = await category({ imageId: image.id });
    const two = await category({ imageId: image.id });
    await admin.delete(`/admin/categories/${one.id}?version=${one.version}`).expect(204);
    expect((await settled(image.id)).status).toBe('READY');
    await admin.delete(`/admin/categories/${two.id}?version=${two.version}`).expect(204);
    await purged(image.id);
  });

  it('refuses unknown images and images of another purpose', async () => {
    const banner = await uploaded(await png(600, 600), { purpose: 'BANNER' });
    for (const imageId of [UNKNOWN_ID, banner.id]) {
      const res = await admin
        .post('/admin/categories', { slug: 'wrong-image', nameEn: 'X', imageId })
        .expect(400);
      expect(res.body.error.details[0].field).toBe('imageId');
    }
  });

  it('checks logos in the store settings the same way', async () => {
    const version = async () =>
      (await superAdmin.get('/admin/settings').expect(200)).body.data.version as number;
    const logo = await uploaded(await png(64, 64), { session: superAdmin, purpose: 'BRAND' });
    const wrong = await superAdmin
      .patch('/admin/settings/store', { version: await version(), logoImageId: UNKNOWN_ID })
      .expect(400);
    expect(wrong.body.error.details[0].field).toBe('logoImageId');
    await superAdmin
      .patch('/admin/settings/store', { version: await version(), logoImageId: logo.id })
      .expect(200);
    // A 64 px original gets one size, not enlarged.
    expect((await settled(logo.id)).renditions).toMatchObject([{ name: 'thumb', width: 64 }]);
    await superAdmin
      .patch('/admin/settings/store', { version: await version(), logoImageId: null })
      .expect(200);
    await purged(logo.id);
  });

  it('cleans up files when an image is deleted while it is being processed', async () => {
    const image = await uploaded(await png(600, 600));
    await settled(image.id);
    await db.query(`UPDATE images SET status = 'PROCESSING' WHERE id = $1`, [image.id]);
    const put = jest.spyOn(MockStorageService.prototype, 'put').mockImplementationOnce(async () => {
      await db.query(`UPDATE images SET deleted_at = now() WHERE id = $1`, [image.id]);
    });
    expect(await processing.process(image.id)).toBe(false);
    put.mockRestore();
    expect(await storage.list('public', `img/${image.id}/`)).toEqual([]);
    expect(await processing.purge(image.id)).toBe(true);
  });

  it('sweeps up lost jobs and unused images', async () => {
    const age = (id: string, hours: number) =>
      db.query(`UPDATE images SET created_at = now() - make_interval(hours => $2) WHERE id = $1`, [
        id,
        hours,
      ]);
    const [unused, used, stuck, abandoned] = await Promise.all(
      [0, 1, 2, 3].map(async () => uploaded(await png(600, 600))),
    );
    await category({ imageId: used!.id });
    await Promise.all([unused, used, stuck, abandoned].map((image) => settled(image!.id)));
    await age(unused!.id, 25);
    await age(used!.id, 25);
    await db.query(
      `UPDATE images SET status = 'PENDING', renditions = '{}', blur_data_url = NULL WHERE id = ANY($1)`,
      [[stuck!.id, abandoned!.id]],
    );
    await category({ imageId: abandoned!.id });
    await age(stuck!.id, 1);
    await age(abandoned!.id, 25);

    await processing.sweep();
    await purged(unused!.id);
    expect((await settled(used!.id)).status).toBe('READY');
    expect((await settled(stuck!.id)).status).toBe('READY');
    expect((await settled(abandoned!.id)).status).toBe('FAILED');
  });

  it('schedules the sweep', async () => {
    const queue = worker.get<Queue>(getQueueToken(QueueName.IMAGES));
    expect(await queue.getJobScheduler('sweep')).toMatchObject({ tz: 'Asia/Karachi' });
  });

  it('knows every column that points at images', async () => {
    const rows = (await db.query(`
      SELECT c.conrelid::regclass::text AS "table", a.attname AS "column"
        FROM pg_constraint c
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
       WHERE c.contype = 'f' AND c.confrelid = 'images'::regclass`)) as {
      table: string;
      column: string;
    }[];
    const names = (list: readonly { table: string; column: string }[]) =>
      list.map((r) => `${r.table}.${r.column}`).sort();
    expect(names(IMAGE_REFERENCES)).toEqual(names(rows));
  });
});
