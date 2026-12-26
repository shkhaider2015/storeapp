import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  AuditActorType,
  type ContrastWarning,
  editableOperationalSettings,
  ErrorCode,
  ImagePurpose,
  OPERATIONAL_SETTING_FIELDS,
  themeContrastWarnings,
  themeSchema,
  WebCacheTag,
} from '@storeapp/shared';
import type Redis from 'ioredis';
import { ClsService } from 'nestjs-cls';
import { Repository } from 'typeorm';
import { currentActor, type RequestContextStore } from '../../core/context/request-context';
import { DomainError } from '../../core/http/domain-error';
import { REDIS } from '../../core/redis/redis.module';
import { TransactionService } from '../../core/state-machine/transaction.service';
import { ImagesService } from '../media/services/images.service';
import { WebCacheService } from '../web-cache/web-cache.service';
import { STORE_SETTINGS_ID, StoreSettings } from './store-settings.entity';

export const SETTINGS_CACHE_KEY = 'settings:v1';
const CACHE_TTL_SECONDS = 600;

/**
 * Caches the settings unless the cache already holds the same or a newer version, so a
 * slow reader or an out-of-order writer can never replace fresh settings with stale ones.
 */
const CACHE_IF_NEWER = `
local current = redis.call('GET', KEYS[1])
if current then
  local ok, cached = pcall(cjson.decode, current)
  if ok and tonumber(cached.version) and tonumber(cached.version) >= tonumber(ARGV[2]) then
    return 0
  end
end
redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[3])
return 1`;

/** Fields staff with `shipping.manage` / `cod.rules` may edit (PATCH /admin/settings/operational). */
export const OPERATIONAL_FIELDS =
  OPERATIONAL_SETTING_FIELDS satisfies readonly (keyof StoreSettings)[];

/** Fields only SUPER_ADMIN may edit (`settings.store`, PATCH /admin/settings/store). */
export const STORE_FIELDS = [
  'brandNameEn',
  'brandNameUr',
  'logoImageId',
  'logoDarkImageId',
  'faviconImageId',
  'defaultLocale',
  'contactEmail',
  'contactPhoneE164',
  'whatsappE164',
  'addressEn',
  'addressUr',
  'theme',
  'socialLinks',
  'orderNumberPrefix',
  'onlinePaymentWindowMinutes',
  'checkoutReservationMinutes',
  'ga4MeasurementId',
  'metaPixelId',
] as const satisfies readonly (keyof StoreSettings)[];

const IMAGE_FIELDS = ['logoImageId', 'logoDarkImageId', 'faviconImageId'] as const;

export type OperationalSettingsPatch = Partial<
  Pick<StoreSettings, (typeof OPERATIONAL_FIELDS)[number]>
>;
export type StoreSettingsPatch = Partial<Pick<StoreSettings, (typeof STORE_FIELDS)[number]>>;

export interface SettingsUpdateResult {
  settings: StoreSettings;
  /** WCAG AA failures in the theme; shown as warnings, saving is not blocked. */
  themeWarnings: ContrastWarning[];
}

/**
 * The store_settings singleton. Reads are served from Redis; every update checks the
 * expected version under a row lock, is audited by the AuditSubscriber (with a diff)
 * and refreshes the cache after commit.
 */
@Injectable()
export class SettingsService {
  private readonly logger = new Logger(SettingsService.name);

  constructor(
    @InjectRepository(StoreSettings) private readonly repo: Repository<StoreSettings>,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly tx: TransactionService,
    private readonly cls: ClsService<RequestContextStore>,
    private readonly images: ImagesService,
    private readonly webCache: WebCacheService,
  ) {}

  async get(): Promise<StoreSettings> {
    const cached = await this.redis.get(SETTINGS_CACHE_KEY).catch((err: unknown) => {
      // The database is the source of truth; Redis being down only costs a query.
      this.logger.warn({ err }, 'Settings cache read failed');
      return null;
    });
    if (cached) return revive(cached);

    const settings = await this.repo.findOneBy({ id: STORE_SETTINGS_ID });
    if (!settings) {
      throw new DomainError(
        ErrorCode.NOT_CONFIGURED,
        'Store settings are missing. Run the seed (pnpm db:seed).',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    await this.cache(settings);
    return settings;
  }

  /**
   * @param permissions the editor's permissions: each field needs one of the permissions
   * in OPERATIONAL_SETTING_PERMISSIONS (shipping fields `shipping.manage`, COD fields
   * `cod.rules`).
   */
  updateOperational(
    patch: OperationalSettingsPatch,
    expectedVersion: number,
    permissions: readonly string[],
  ): Promise<SettingsUpdateResult> {
    const changes = pick(patch, OPERATIONAL_FIELDS);
    const editable = new Set<string>(editableOperationalSettings(permissions));
    const denied = Object.keys(changes).filter((field) => !editable.has(field));
    if (denied.length) {
      throw new DomainError(
        ErrorCode.FORBIDDEN,
        'You do not have permission to change some of these settings',
        HttpStatus.FORBIDDEN,
        denied.map((field) => ({ field, message: 'Not allowed for your role' })),
      );
    }
    return this.update(changes, expectedVersion);
  }

  updateStore(patch: StoreSettingsPatch, expectedVersion: number): Promise<SettingsUpdateResult> {
    if (patch.theme !== undefined) {
      const parsed = themeSchema.safeParse(patch.theme);
      if (!parsed.success) {
        throw new DomainError(
          ErrorCode.VALIDATION_FAILED,
          'The theme is not valid',
          HttpStatus.BAD_REQUEST,
          parsed.error.issues.map((issue) => ({
            field: ['theme', ...issue.path.map(String)].join('.'),
            message: issue.message,
          })),
        );
      }
      patch = { ...patch, theme: parsed.data };
    }
    return this.update(pick(patch, STORE_FIELDS), expectedVersion);
  }

  private async update(
    changes: Partial<StoreSettings>,
    expectedVersion: number,
  ): Promise<SettingsUpdateResult> {
    const actor = currentActor(this.cls);
    const settings = await this.tx.run(async (tx) => {
      const { manager } = tx;
      const current = await manager.findOne(StoreSettings, {
        where: { id: STORE_SETTINGS_ID },
        lock: { mode: 'pessimistic_write' },
      });
      if (!current) throw DomainError.notFound('Store settings are missing');
      if (current.version !== expectedVersion) {
        throw DomainError.conflict(
          ErrorCode.VERSION_CONFLICT,
          'The settings were changed by someone else. Reload and try again.',
        );
      }
      const replaced: string[] = [];
      for (const field of IMAGE_FIELDS) {
        const next = changes[field];
        const previous = current[field];
        if (next === undefined || next === previous) continue;
        if (next) await this.images.attach(manager, next, ImagePurpose.BRAND, field);
        if (previous) replaced.push(previous);
      }
      Object.assign(current, changes, {
        updatedBy: actor.type === AuditActorType.STAFF ? (actor.id ?? null) : null,
      });
      // save(), not update(): the AuditSubscriber only sees entity-manager saves.
      const saved = await manager.save(current);
      for (const id of new Set(replaced)) await this.images.release(tx, id);
      return saved;
    });
    await this.cache(settings);
    await this.webCache.expire([WebCacheTag.SETTINGS]);
    return { settings, themeWarnings: themeContrastWarnings(settings.theme) };
  }

  /** Best effort: a failed write leaves at most a 10-minute-old copy (the TTL). */
  private async cache(settings: StoreSettings): Promise<void> {
    try {
      await this.redis.eval(
        CACHE_IF_NEWER,
        1,
        SETTINGS_CACHE_KEY,
        JSON.stringify(settings),
        settings.version,
        CACHE_TTL_SECONDS,
      );
    } catch (err) {
      this.logger.error({ err }, 'Settings cache write failed');
    }
  }
}

function pick<T extends object>(patch: T, fields: readonly string[]): Partial<StoreSettings> {
  return Object.fromEntries(
    Object.entries(patch).filter(([key, value]) => fields.includes(key) && value !== undefined),
  ) as Partial<StoreSettings>;
}

function revive(json: string): StoreSettings {
  const value = JSON.parse(json) as StoreSettings & { updatedAt: string };
  return Object.assign(new StoreSettings(), value, { updatedAt: new Date(value.updatedAt) });
}
