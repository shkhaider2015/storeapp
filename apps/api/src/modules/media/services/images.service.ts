import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  ErrorCode,
  hasAnyPermission,
  IMAGE_PURPOSE_RULES,
  ImagePurpose,
  ImageStatus,
} from '@storeapp/shared';
import { type EntityManager, In, Repository } from 'typeorm';
import { type AuthenticatedStaff } from '../../../core/auth/authenticated-staff';
import { uuidv7 } from '../../../core/database/uuid';
import { DomainError } from '../../../core/http/domain-error';
import { TransactionService, type Tx } from '../../../core/state-machine/transaction.service';
import { STORAGE_SERVICE, type StorageService } from '../../storage/storage-service.interface';
import { type ImageDto } from '../dto/image.dto';
import { Image } from '../entities/image.entity';
import { ImageChangedEvent, ImageDeletedEvent, ImageUploadedEvent } from '../events/image.events';
import { inspectImage, RENDITION_ORDER } from './image-file';
import { isReferenced } from './image-references';

const EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const;

export interface UploadImageInput {
  file: Buffer;
  purpose: ImagePurpose;
  altEn?: string | null;
  altUr?: string | null;
}

/**
 * Uploads and image records. Other modules point at images by id: they call `attach` when
 * they store an id and `release` when they drop one, in their own transaction.
 */
@Injectable()
export class ImagesService {
  private readonly logger = new Logger(ImagesService.name);

  constructor(
    @InjectRepository(Image) private readonly repo: Repository<Image>,
    @Inject(STORAGE_SERVICE) private readonly storage: StorageService,
    private readonly tx: TransactionService,
  ) {}

  /** Stores the original and queues processing; the renditions follow a few seconds later. */
  async upload(input: UploadImageInput, actor: AuthenticatedStaff): Promise<ImageDto> {
    const { uploadPermission } = IMAGE_PURPOSE_RULES[input.purpose];
    if (!uploadPermission || !hasAnyPermission(actor.permissions, [uploadPermission])) {
      throw new DomainError(
        ErrorCode.FORBIDDEN,
        'You do not have permission to upload this kind of image',
        HttpStatus.FORBIDDEN,
      );
    }
    const info = await inspectImage(input.file, input.purpose);
    const id = uuidv7();
    const originalKey = `originals/${id}.${EXTENSIONS[info.mime]}`;
    await this.storeOriginal(originalKey, input.file, info.mime);
    try {
      const image = await this.tx.run(async (tx) => {
        const saved = await tx.manager.save(
          tx.manager.create(Image, {
            ...info,
            id,
            purpose: input.purpose,
            originalKey,
            bytes: input.file.length,
            status: ImageStatus.PENDING,
            renditions: {},
            blurDataUrl: null,
            altEn: input.altEn ?? null,
            altUr: input.altUr ?? null,
            createdBy: actor.id,
          }),
        );
        tx.publishAfterCommit(new ImageUploadedEvent(id));
        return saved;
      });
      return this.toDto(image);
    } catch (err) {
      await this.storage
        .delete('private', originalKey)
        .catch((e: unknown) => this.logger.warn({ err: e, originalKey }, 'Original left behind'));
      throw err;
    }
  }

  /** One image. Customers' private photos are not found here. */
  async get(id: string): Promise<ImageDto> {
    const image = await this.repo.findOneBy({ id });
    if (!image || image.purpose === ImagePurpose.RETURN_EVIDENCE) {
      throw DomainError.notFound('Image not found');
    }
    return this.toDto(image);
  }

  /** Sets the text read out for an image. Needs the permission that uploads such images. */
  updateAlt(
    id: string,
    alt: { altEn?: string | null; altUr?: string | null },
    actor: AuthenticatedStaff,
  ): Promise<ImageDto> {
    return this.tx.run(async (tx) => {
      const { manager } = tx;
      const image = await manager.findOne(Image, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!image || image.purpose === ImagePurpose.RETURN_EVIDENCE) {
        throw DomainError.notFound('Image not found');
      }
      const { uploadPermission } = IMAGE_PURPOSE_RULES[image.purpose];
      if (!uploadPermission || !hasAnyPermission(actor.permissions, [uploadPermission])) {
        throw new DomainError(
          ErrorCode.FORBIDDEN,
          'You do not have permission to edit this kind of image',
          HttpStatus.FORBIDDEN,
        );
      }
      if (alt.altEn !== undefined) image.altEn = alt.altEn;
      if (alt.altUr !== undefined) image.altUr = alt.altUr;
      const saved = await manager.save(image);
      tx.publishAfterCommit(new ImageChangedEvent(id));
      return this.toDto(saved);
    });
  }

  /** Images by id, for the records that show them. */
  async findByIds(
    manager: EntityManager,
    ids: readonly (string | null)[],
  ): Promise<Map<string, ImageDto>> {
    const wanted = [...new Set(ids.filter((id) => id !== null))];
    if (!wanted.length) return new Map();
    const images = await manager.findBy(Image, { id: In(wanted) });
    return new Map(images.map((image) => [image.id, this.toDto(image)]));
  }

  /**
   * Checks that a record may use this image, and keeps it from being deleted until the
   * transaction ends. It may still be processing. `field` names the input in the error.
   */
  async attach(
    manager: EntityManager,
    id: string,
    purpose: ImagePurpose,
    field: string,
  ): Promise<void> {
    const image = await manager.findOne(Image, {
      where: { id },
      lock: { mode: 'pessimistic_read' },
    });
    if (!image || image.purpose !== purpose || image.status === ImageStatus.FAILED) {
      throw DomainError.invalidField(field, 'usableImage', 'Choose another image');
    }
  }

  /** Call after a record stopped using an image: deletes it unless something else uses it. */
  async release(tx: Tx, id: string): Promise<void> {
    const image = await tx.manager.findOne(Image, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!image || (await isReferenced(tx.manager, id))) return;
    await tx.manager.softRemove(image);
    tx.publishAfterCommit(new ImageDeletedEvent(id));
  }

  private async storeOriginal(key: string, body: Buffer, contentType: string): Promise<void> {
    try {
      await this.storage.put('private', { key, body, contentType });
    } catch (err) {
      if (err instanceof DomainError) throw err;
      this.logger.error({ err }, 'Storing an upload failed');
      throw new DomainError(
        ErrorCode.SERVICE_UNAVAILABLE,
        'File storage is not reachable',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
  }

  private toDto(image: Image): ImageDto {
    return {
      id: image.id,
      purpose: image.purpose,
      status: image.status,
      width: image.width,
      height: image.height,
      altEn: image.altEn,
      altUr: image.altUr,
      blurDataUrl: image.blurDataUrl,
      renditions: RENDITION_ORDER.flatMap((name) => {
        const rendition = image.renditions[name];
        if (!rendition) return [];
        const { webp, jpeg } = rendition;
        return {
          name,
          width: webp.width,
          height: webp.height,
          webpUrl: this.storage.publicUrl(webp.key),
          jpegUrl: this.storage.publicUrl(jpeg.key),
        };
      }),
      createdAt: image.createdAt,
    };
  }
}
