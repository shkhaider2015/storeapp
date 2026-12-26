import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { type CoverageOverride, ErrorCode } from '@storeapp/shared';
import { DataSource, In } from 'typeorm';
import { uuidv7 } from '../../../core/database/uuid';
import { DomainError } from '../../../core/http/domain-error';
import { Paginated } from '../../../core/http/paginated';
import { TransactionService } from '../../../core/state-machine/transaction.service';
import { City } from '../../geography/entities/city.entity';
import { CourierCityCoverage } from '../entities/courier-city-coverage.entity';
import { type CourierCity } from '../providers/courier-provider.interface';
import { CouriersService } from './couriers.service';

export interface CoverageQuery {
  page: number;
  pageSize: number;
  search?: string;
  /** `NONE`: cities without an override. */
  override?: CoverageOverride | 'NONE';
  /** Served or not, after the override. */
  served?: boolean;
}

export interface CoverageRow {
  city: City;
  coverage: CourierCityCoverage | null;
}

export interface SyncResult {
  listed: number;
  /** Our cities on the courier's list. */
  served: number;
  /** Names on the courier's list that match none of our cities (at most 50). */
  unmatched: string[];
}

const UNMATCHED_MAX = 50;

/** Letters and digits only, lower case: "D.G. Khan" and "dg khan" are the same city. */
export function cityKey(name: string): string {
  return name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

/** Served after the override: an ALLOW, or listed by the courier without a BLOCK. */
const SERVED_SQL = `(coverage.admin_override = 'ALLOW' OR (coverage.admin_override IS NULL AND coverage.api_serviceable))`;

/** Which cities each courier delivers to: its own list, and staff overrides. */
@Injectable()
export class CourierCoverageService {
  private readonly logger = new Logger(CourierCoverageService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tx: TransactionService,
    private readonly couriers: CouriersService,
  ) {}

  /** Every active city, or a city with an override, with what the courier does there. */
  async list(courierId: string, query: CoverageQuery): Promise<Paginated<CoverageRow>> {
    await this.couriers.get(courierId);
    const { page, pageSize, search, override, served } = query;
    const cities = this.dataSource.manager
      .createQueryBuilder(City, 'city')
      .leftJoin(
        CourierCityCoverage,
        'coverage',
        'coverage.city_id = city.id AND coverage.courier_id = :courierId',
        { courierId },
      )
      .where('(city.is_active OR coverage.admin_override IS NOT NULL)')
      .orderBy('city.province', 'ASC')
      .addOrderBy('city.name_en', 'ASC')
      .skip((page - 1) * pageSize)
      .take(pageSize);
    if (search) {
      cities.andWhere('(city.name_en ILIKE :text OR city.name_ur ILIKE :text)', {
        text: `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`,
      });
    }
    if (override === 'NONE') cities.andWhere('coverage.admin_override IS NULL');
    else if (override) cities.andWhere('coverage.admin_override = :override', { override });
    if (served !== undefined) {
      cities.andWhere(served ? SERVED_SQL : `NOT COALESCE(${SERVED_SQL}, false)`);
    }
    const [found, total] = await cities.getManyAndCount();
    const rows = found.length
      ? await this.dataSource.manager.find(CourierCityCoverage, {
          where: { courierId, cityId: In(found.map((city) => city.id)) },
          relations: { overrider: true },
        })
      : [];
    const byCity = new Map(rows.map((row) => [row.cityId, row]));
    return new Paginated(
      found.map((city) => ({ city, coverage: byCity.get(city.id) ?? null })),
      { page, pageSize, total },
    );
  }

  /** `override` null clears it. Audited, as a change by staff. */
  setOverride(
    courierId: string,
    cityId: string,
    override: CoverageOverride | null,
    reason: string | null,
    actorId: string,
  ): Promise<CoverageRow> {
    return this.tx.run(async ({ manager }) => {
      await this.couriers.get(courierId, manager);
      const city = await manager.findOneBy(City, { id: cityId });
      if (!city) throw DomainError.notFound('City not found');
      await manager.query(
        `INSERT INTO courier_city_coverage (id, courier_id, city_id) VALUES ($1, $2, $3)
         ON CONFLICT (courier_id, city_id) DO NOTHING`,
        [uuidv7(), courierId, cityId],
      );
      const coverage = await manager.findOneOrFail(CourierCityCoverage, {
        where: { courierId, cityId },
        lock: { mode: 'pessimistic_write' },
      });
      const set = override !== null;
      await manager.save(
        Object.assign(coverage, {
          adminOverride: override,
          overrideReason: set ? reason : null,
          overrideBy: set ? actorId : null,
          overrideAt: set ? new Date() : null,
        }),
      );
      return {
        city,
        coverage: await manager.findOneOrFail(CourierCityCoverage, {
          where: { id: coverage.id },
          relations: { overrider: true },
        }),
      };
    });
  }

  /**
   * Fetches the courier's list and records, for each of our cities, whether it is on it. Names
   * match our English name or an alias. Overrides stay as they are. Not audited: it is data
   * from the courier, written every day.
   */
  async sync(courierId: string): Promise<SyncResult> {
    const { courier, configured } = await this.couriers.get(courierId);
    const provider = this.couriers.provider(courier.code);
    if (!configured || !provider) {
      throw new DomainError(
        ErrorCode.NOT_CONFIGURED,
        'This courier is not configured',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    // Outside the transaction: never wait for another system while holding locks.
    const listed = await provider.listServiceableCities();
    const cities = await this.dataSource.manager.find(City, { order: { id: 'ASC' } });
    const { matches, unmatched } = match(cities, listed);

    await this.tx.run(async ({ manager }) => {
      const rows = cities.map((city) => ({ city, listed: matches.get(city.id) ?? null }));
      await manager.query(
        `INSERT INTO courier_city_coverage
           (id, courier_id, city_id, courier_city_code, courier_city_name, api_serviceable,
            api_cod_available, last_synced_at)
         SELECT r.id, $1, r.city_id, r.code, r.name, r.served, r.cod, now()
           FROM unnest($2::uuid[], $3::uuid[], $4::text[], $5::text[], $6::boolean[], $7::boolean[])
             AS r(id, city_id, code, name, served, cod)
         ON CONFLICT (courier_id, city_id) DO UPDATE SET
           courier_city_code = EXCLUDED.courier_city_code,
           courier_city_name = EXCLUDED.courier_city_name,
           api_serviceable = EXCLUDED.api_serviceable,
           api_cod_available = EXCLUDED.api_cod_available,
           last_synced_at = EXCLUDED.last_synced_at,
           updated_at = now()`,
        [
          courierId,
          rows.map(() => uuidv7()),
          rows.map((row) => row.city.id),
          rows.map((row) => row.listed?.code ?? null),
          rows.map((row) => row.listed?.name ?? null),
          rows.map((row) => row.listed !== null),
          rows.map((row) => row.listed?.codAvailable ?? false),
        ],
      );
    });
    const result = {
      listed: listed.length,
      served: matches.size,
      unmatched: unmatched.slice(0, UNMATCHED_MAX),
    };
    this.logger.log(
      {
        courier: courier.code,
        listed: result.listed,
        served: result.served,
        unmatched: unmatched.length,
      },
      'Courier cities synced',
    );
    return result;
  }

  /** Couriers never synced yet, for the worker's first start. */
  async neverSynced(): Promise<string[]> {
    const views = await this.couriers.list();
    const available = views.filter((view) => view.configured).map((view) => view.courier.id);
    if (!available.length) return [];
    const synced = (await this.dataSource.manager.query(
      `SELECT DISTINCT courier_id FROM courier_city_coverage
        WHERE courier_id = ANY($1::uuid[]) AND last_synced_at IS NOT NULL`,
      [available],
    )) as { courier_id: string }[];
    const done = new Set(synced.map((row) => row.courier_id));
    return available.filter((id) => !done.has(id));
  }
}

function match(
  cities: readonly City[],
  listed: readonly CourierCity[],
): { matches: Map<string, CourierCity>; unmatched: string[] } {
  const byKey = new Map<string, string>();
  for (const city of cities) {
    for (const name of [city.nameEn, ...city.aliases]) {
      const key = cityKey(name);
      if (key && !byKey.has(key)) byKey.set(key, city.id);
    }
  }
  const matches = new Map<string, CourierCity>();
  const unmatched: string[] = [];
  for (const entry of listed) {
    const cityId = byKey.get(cityKey(entry.name));
    if (!cityId) unmatched.push(entry.name);
    // The first entry wins: a courier may list a city twice.
    else if (!matches.has(cityId)) matches.set(cityId, entry);
  }
  return { matches, unmatched };
}
