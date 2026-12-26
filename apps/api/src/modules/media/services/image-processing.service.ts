import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { ActorType, imageMachine, ImageStatus, StatusEntityType } from '@storeapp/shared';
import type { Queue } from 'bullmq';
import { createHash } from 'node:crypto';
import { DataSource, type EntityManager } from 'typeorm';
import { QueueName } from '../../../core/queues/queue-names';
import { StateMachineService } from '../../../core/state-machine/state-machine.service';
import { TransactionService, type Tx } from '../../../core/state-machine/transaction.service';
import {
  STORAGE_SERVICE,
  type StorageService,
  type StoredObject,
} from '../../storage/storage-service.interface';
import { Image, type StoredRendition, type StoredRenditions } from '../entities/image.entity';
import { ImageChangedEvent } from '../events/image.events';
import { type RenderedFile, renderImage } from './image-file';
import { unreferencedSql } from './image-references';
import { ImageJob, type ImageJobData } from './image-jobs';
import { ImagesService } from './images.service';

/** Keys contain a hash of the content, so a URL never changes what it shows. */
const IMMUTABLE = 'public, max-age=31536000, immutable';

/** Jobs lost with Redis, or whose worker died, are queued again after this long. */
const STUCK_MINUTES = 30;
/** After this long, an unprocessed image fails and an image nothing uses is deleted. */
const ABANDONED_HOURS = 24;
const SWEEP_BATCH = 500;

export interface SweepResult {
  requeued: number;
  failed: number;
  unused: number;
  purged: number;
}

/** The worker's side of images. Every step may safely run twice. */
@Injectable()
export class ImageProcessingService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Inject(STORAGE_SERVICE) private readonly storage: StorageService,
    @InjectQueue(QueueName.IMAGES) private readonly queue: Queue<ImageJobData>,
    private readonly tx: TransactionService,
    private readonly stateMachine: StateMachineService,
    private readonly images: ImagesService,
  ) {}

  /** Generates and stores the renditions. False when there was nothing (left) to do. */
  async process(id: string): Promise<boolean> {
    const image = await this.start(id);
    if (!image) return false;

    const rendered = await renderImage(await this.storage.get('private', image.originalKey));
    const renditions: StoredRenditions = {};
    const objects: StoredObject[] = [];
    const add = (name: string, extension: string, contentType: string, file: RenderedFile) => {
      const hash = createHash('sha256').update(file.body).digest('hex').slice(0, 16);
      const key = `${publicPrefix(id)}${name}-${hash}.${extension}`;
      objects.push({ key, body: file.body, contentType, cacheControl: IMMUTABLE });
      const { width, height } = file;
      return { key, width, height, bytes: file.body.length } satisfies StoredRendition;
    };
    for (const { name, webp, jpeg } of rendered.renditions) {
      renditions[name] = {
        webp: add(name, 'webp', 'image/webp', webp),
        jpeg: add(name, 'jpg', 'image/jpeg', jpeg),
      };
    }
    await Promise.all(objects.map((object) => this.storage.put('public', object)));

    const kept = await this.tx.run(async (tx) => {
      const current = await lock(tx.manager, id);
      if (!current) return false;
      // Another worker may have finished it; its files have the same names.
      if (current.status !== ImageStatus.PROCESSING) return true;
      await tx.manager.save(
        Object.assign(current, { renditions, blurDataUrl: rendered.blurDataUrl }),
      );
      await this.transition(tx, current, 'COMPLETE');
      tx.publishAfterCommit(new ImageChangedEvent(id));
      return true;
    });
    // Deleted while it was being processed: its purge may already have run.
    if (!kept) await Promise.all(objects.map(({ key }) => this.storage.delete('public', key)));
    return kept;
  }

  async fail(id: string): Promise<void> {
    await this.tx.run(async (tx) => {
      const image = await lock(tx.manager, id);
      if (image && !isFinal(image.status)) await this.transition(tx, image, 'FAIL');
    });
  }

  /** Removes the files of a deleted image, then its row. */
  async purge(id: string): Promise<boolean> {
    const image = await this.dataSource.manager.findOne(Image, {
      where: { id },
      withDeleted: true,
    });
    if (!image?.deletedAt) return false;
    // Listed, not read from the row: a job that died half-way leaves files the row doesn't name.
    const keys = await this.storage.list('public', publicPrefix(id));
    await Promise.all(keys.map((key) => this.storage.delete('public', key)));
    await this.storage.delete('private', image.originalKey);
    // Not remove(): the deletion was audited when the image was marked as deleted.
    await this.dataSource.manager.delete(Image, { id });
    return true;
  }

  /** Repairs what lost jobs left behind and deletes uploads that were never used. */
  async sweep(): Promise<SweepResult> {
    const ids = async (where: string, params: unknown[]) =>
      (
        (await this.dataSource.query(
          `SELECT id FROM images WHERE ${where} ORDER BY created_at LIMIT ${SWEEP_BATCH}`,
          params,
        )) as { id: string }[]
      ).map((row) => row.id);
    const unfinished = `deleted_at IS NULL AND status IN ('PENDING', 'PROCESSING')`;

    const abandoned = await ids(
      `${unfinished} AND created_at < now() - make_interval(hours => $1)`,
      [ABANDONED_HOURS],
    );
    for (const id of abandoned) await this.fail(id);

    const stuck = await ids(`${unfinished} AND created_at < now() - make_interval(mins => $1)`, [
      STUCK_MINUTES,
    ]);
    await this.enqueue(ImageJob.PROCESS, stuck);

    const unused = await ids(
      `deleted_at IS NULL AND created_at < now() - make_interval(hours => $1)
         AND ${unreferencedSql('images.id')}`,
      [ABANDONED_HOURS],
    );
    for (const id of unused) await this.tx.run((tx) => this.images.release(tx, id));

    const deleted = await ids(`deleted_at < now() - make_interval(mins => $1)`, [STUCK_MINUTES]);
    await this.enqueue(ImageJob.PURGE, deleted);

    return {
      requeued: stuck.length,
      failed: abandoned.length,
      unused: unused.length,
      purged: deleted.length,
    };
  }

  private async enqueue(name: ImageJob, ids: string[]): Promise<void> {
    if (ids.length) {
      await this.queue.addBulk(ids.map((imageId) => ({ name, data: { imageId } })));
    }
  }

  private start(id: string): Promise<Image | null> {
    return this.tx.run(async (tx) => {
      const image = await lock(tx.manager, id);
      if (!image || isFinal(image.status)) return null;
      if (image.status === ImageStatus.PENDING) await this.transition(tx, image, 'START');
      return image;
    });
  }

  private async transition(tx: Tx, image: Image, event: 'START' | 'COMPLETE' | 'FAIL') {
    await this.stateMachine.transition(tx, {
      machine: imageMachine,
      entityType: StatusEntityType.IMAGE,
      target: { table: 'images', id: image.id, versionColumn: null },
      from: image.status,
      event,
      actor: { type: ActorType.JOB },
    });
  }
}

const publicPrefix = (id: string) => `img/${id}/`;

const isFinal = (status: ImageStatus) =>
  status === ImageStatus.READY || status === ImageStatus.FAILED;

function lock(manager: EntityManager, id: string): Promise<Image | null> {
  return manager.findOne(Image, { where: { id }, lock: { mode: 'pessimistic_write' } });
}
