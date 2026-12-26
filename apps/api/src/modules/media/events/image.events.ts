import { type DomainEvent } from '../../../core/state-machine/transaction.service';

export class ImageUploadedEvent implements DomainEvent {
  static readonly NAME = 'image.uploaded';
  readonly name = ImageUploadedEvent.NAME;
  constructor(readonly imageId: string) {}
}

/** It became READY, or its alt text changed. */
export class ImageChangedEvent implements DomainEvent {
  static readonly NAME = 'image.changed';
  readonly name = ImageChangedEvent.NAME;
  constructor(readonly imageId: string) {}
}

/** The row is marked deleted; its files are still in storage. */
export class ImageDeletedEvent implements DomainEvent {
  static readonly NAME = 'image.deleted';
  readonly name = ImageDeletedEvent.NAME;
  constructor(readonly imageId: string) {}
}
