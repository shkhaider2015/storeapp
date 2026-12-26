import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  type CouponPaymentRestriction,
  couponTermsProblems,
  type CouponTermsField,
  type CouponScope,
  CouponRedemptionStatus,
  CouponState,
  type CouponType,
  ErrorCode,
  normalizeCouponCode,
} from '@storeapp/shared';
import { DataSource, type EntityManager, type EntityTarget, In, type ObjectLiteral } from 'typeorm';
import { likeTerm } from '../../../core/database/like';
import { DomainError } from '../../../core/http/domain-error';
import { assignDefined, takenField, versionConflict } from '../../../core/http/edit-rules';
import { Paginated } from '../../../core/http/paginated';
import { TransactionService } from '../../../core/state-machine/transaction.service';
import { Category } from '../../catalog/entities/category.entity';
import { Product } from '../../catalog/entities/product.entity';
import { CouponCategory } from '../entities/coupon-category.entity';
import { CouponProduct } from '../entities/coupon-product.entity';
import { CouponRedemption } from '../entities/coupon-redemption.entity';
import { Coupon } from '../entities/coupon.entity';

export interface CouponListQuery {
  page: number;
  pageSize: number;
  search?: string;
  state?: CouponState;
}

/** Dates are ISO strings with an offset. */
export interface CouponContent {
  description?: string | null;
  value: number;
  maxDiscount?: number | null;
  minOrderValue?: number | null;
  startsAt?: string | null;
  endsAt?: string | null;
  usageLimitTotal?: number | null;
  usageLimitPerCustomer?: number | null;
  scope: CouponScope;
  categoryIds?: string[];
  productIds?: string[];
  excludeSaleItems?: boolean;
  paymentMethodRestriction?: CouponPaymentRestriction;
  isActive?: boolean;
}

export type CreateCouponInput = CouponContent & { code: string; type: CouponType };
export type UpdateCouponInput = Partial<CouponContent> & { version: number };

export interface NamedRecord {
  id: string;
  nameEn: string;
  nameUr: string | null;
}

export interface CouponView {
  coupon: Coupon;
  categories: NamedRecord[];
  products: NamedRecord[];
}

/** A coupon with the ids it is limited to, for the pricing engine. */
export interface CouponWithScope {
  coupon: Coupon;
  categoryIds: string[];
  productIds: string[];
}

/** The same rules as `couponState()`, for the list filter. Each state excludes the ones above. */
const STATE_SQL: Record<CouponState, string> = {
  DISABLED: 'NOT coupon.is_active',
  EXPIRED: 'coupon.is_active AND coupon.ends_at <= now()',
  USED_UP: `coupon.is_active AND (coupon.ends_at IS NULL OR coupon.ends_at > now())
    AND coupon.times_used >= coupon.usage_limit_total`,
  SCHEDULED: `coupon.is_active AND (coupon.ends_at IS NULL OR coupon.ends_at > now())
    AND (coupon.usage_limit_total IS NULL OR coupon.times_used < coupon.usage_limit_total)
    AND coupon.starts_at > now()`,
  ACTIVE: `coupon.is_active AND (coupon.ends_at IS NULL OR coupon.ends_at > now())
    AND (coupon.usage_limit_total IS NULL OR coupon.times_used < coupon.usage_limit_total)
    AND (coupon.starts_at IS NULL OR coupon.starts_at <= now())`,
};

const PROBLEM_TEXT: Partial<Record<CouponTermsField, string>> = {
  value: 'This value does not fit the coupon type',
  maxDiscount: 'Only percentage coupons have a maximum discount',
  endsAt: 'The end must be after the start',
  categoryIds: 'Choose categories exactly when the coupon is limited to categories',
  productIds: 'Choose products exactly when the coupon is limited to products',
};

/** Coupons (`coupons.manage`). What a coupon is worth is decided in the `pricing` module. */
@Injectable()
export class CouponsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tx: TransactionService,
  ) {}

  /** Newest first. */
  async list({ page, pageSize, search, state }: CouponListQuery): Promise<Paginated<Coupon>> {
    const coupons = this.dataSource.manager
      .createQueryBuilder(Coupon, 'coupon')
      .orderBy('coupon.createdAt', 'DESC')
      .addOrderBy('coupon.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize);
    if (search) {
      coupons.andWhere('(coupon.code::text ILIKE :term OR coupon.description ILIKE :term)', {
        term: likeTerm(search),
      });
    }
    if (state) coupons.andWhere(STATE_SQL[state]);
    const [items, total] = await coupons.getManyAndCount();
    return new Paginated(items, { page, pageSize, total });
  }

  get(id: string): Promise<CouponView> {
    return this.view(this.dataSource.manager, id);
  }

  create(input: CreateCouponInput, actorId: string): Promise<CouponView> {
    const { categoryIds = [], productIds = [], startsAt, endsAt, ...content } = input;
    return this.tx.run(async ({ manager }) => {
      const code = normalizeCouponCode(input.code);
      if (await manager.existsBy(Coupon, { code })) {
        throw takenField('code', 'Another coupon has this code');
      }
      const coupon = manager.create(Coupon, {
        ...content,
        code,
        description: input.description ?? null,
        maxDiscount: input.maxDiscount ?? null,
        minOrderValue: input.minOrderValue ?? null,
        startsAt: toDate(startsAt) ?? null,
        endsAt: toDate(endsAt) ?? null,
        usageLimitTotal: input.usageLimitTotal ?? null,
        usageLimitPerCustomer: input.usageLimitPerCustomer ?? null,
        timesUsed: 0,
        createdBy: actorId,
        updatedBy: actorId,
      });
      assertTerms(coupon, categoryIds, productIds);
      await manager.save(coupon);
      await this.setScope(manager, coupon.id, categoryIds, productIds);
      return this.view(manager, coupon.id);
    });
  }

  /** Changes apply to carts at once; orders already placed keep their discount. */
  update(id: string, input: UpdateCouponInput, actorId: string): Promise<CouponView> {
    const { version, categoryIds, productIds, startsAt, endsAt, ...content } = input;
    return this.tx.run(async ({ manager }) => {
      const coupon = await this.lock(manager, id, version);
      const current = await this.scopeOf(manager, id);
      assignDefined<Coupon>(coupon, {
        ...content,
        startsAt: toDate(startsAt),
        endsAt: toDate(endsAt),
        updatedBy: actorId,
      });
      const categories = categoryIds ?? current.categoryIds;
      const products = productIds ?? current.productIds;
      assertTerms(coupon, categories, products);
      await manager.save(coupon);
      await this.setScope(manager, id, categories, products);
      return this.view(manager, id);
    });
  }

  /** The code can then be used for a new coupon. Redemptions stay. */
  async remove(id: string, version: number): Promise<void> {
    await this.tx.run(async ({ manager }) => {
      await manager.softRemove(await this.lock(manager, id, version));
    });
  }

  async redemptions(
    id: string,
    { page, pageSize }: { page: number; pageSize: number },
  ): Promise<Paginated<CouponRedemption>> {
    const { manager } = this.dataSource;
    if (!(await manager.existsBy(Coupon, { id }))) throw notFound();
    const [items, total] = await manager.findAndCount(CouponRedemption, {
      where: { couponId: id },
      order: { createdAt: 'DESC', id: 'DESC' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
    return new Paginated(items, { page, pageSize, total });
  }

  /** Null when no coupon has this code. It may be disabled or out of date. */
  async findByCode(
    code: string,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<CouponWithScope | null> {
    const coupon = await manager.findOneBy(Coupon, { code: normalizeCouponCode(code) });
    return coupon && { coupon, ...(await this.scopeOf(manager, coupon.id)) };
  }

  /**
   * Uses that count against the limit per customer: those of the account, and those of its
   * verified phone or of the order's phone, so ordering as a guest does not get around it.
   */
  async usesBy(
    couponId: string,
    { customerId, phoneE164 }: { customerId: string | null; phoneE164: string | null },
    manager: EntityManager = this.dataSource.manager,
  ): Promise<number> {
    if (!customerId && !phoneE164) return 0;
    const [{ uses }] = (await manager.query(
      `SELECT count(*)::int AS uses FROM coupon_redemptions r
        WHERE r.coupon_id = $1 AND r.status = 'ACTIVE'
          AND (r.customer_id = $2 OR r.phone_e164 = $3
               OR r.phone_e164 = (SELECT c.phone_e164 FROM customers c
                                   WHERE c.id = $2 AND c.phone_verified_at IS NOT NULL))`,
      [couponId, customerId, phoneE164],
    )) as [{ uses: number }];
    return uses;
  }

  /**
   * Keeps the coupon as it is until the transaction ends, so that its limits hold when two
   * orders use it at once. Always before locking variants (docs/conventions/backend.md).
   */
  async lockByCode(manager: EntityManager, code: string): Promise<void> {
    await manager.query(
      `SELECT 1 FROM coupons WHERE code = $1::citext AND deleted_at IS NULL FOR UPDATE`,
      [normalizeCouponCode(code)],
    );
  }

  /** Counts one use, for a coupon the caller has locked and priced. */
  async redeem(
    manager: EntityManager,
    use: Pick<
      CouponRedemption,
      'couponId' | 'orderId' | 'customerId' | 'phoneE164' | 'discountAmount'
    >,
  ): Promise<void> {
    const [, counted] = (await manager.query(
      `UPDATE coupons SET times_used = times_used + 1
        WHERE id = $1 AND (usage_limit_total IS NULL OR times_used < usage_limit_total)`,
      [use.couponId],
    )) as [unknown, number];
    if (!counted) {
      throw DomainError.conflict(ErrorCode.COUPON_USED_UP, 'This coupon has been used up');
    }
    await manager.save(
      manager.create(CouponRedemption, { ...use, status: CouponRedemptionStatus.ACTIVE }),
    );
  }

  /**
   * The coupon of an order, with its scope, even when it was deleted since: staff edits
   * recalculate it on the new lines (docs/11-workflows.md §6).
   */
  async findForOrder(manager: EntityManager, couponId: string): Promise<CouponWithScope | null> {
    const coupon = await manager.findOne(Coupon, { where: { id: couponId }, withDeleted: true });
    return coupon && { coupon, ...(await this.scopeOf(manager, coupon.id)) };
  }

  /** An edit changed what the coupon takes off the order. */
  async reprice(manager: EntityManager, orderId: string, discountAmount: number): Promise<void> {
    await manager.update(CouponRedemption, { orderId }, { discountAmount });
  }

  /** The order was cancelled: its use of a coupon no longer counts. */
  async giveBack(manager: EntityManager, orderId: string): Promise<void> {
    await this.recount(manager, orderId, CouponRedemptionStatus.REVERSED, -1);
  }

  /** The order is back after all. Counts even when the coupon was used up meanwhile. */
  async takeAgain(manager: EntityManager, orderId: string): Promise<void> {
    await this.recount(manager, orderId, CouponRedemptionStatus.ACTIVE, 1);
  }

  private async recount(
    manager: EntityManager,
    orderId: string,
    status: CouponRedemptionStatus,
    delta: 1 | -1,
  ): Promise<void> {
    const redemption = await manager.findOneBy(CouponRedemption, { orderId });
    if (!redemption || redemption.status === status) return;
    await manager.query(
      `UPDATE coupons SET times_used = GREATEST(times_used + $2::int, 0) WHERE id = $1`,
      [redemption.couponId, delta],
    );
    const reversedAt = status === CouponRedemptionStatus.REVERSED ? new Date() : null;
    await manager.update(CouponRedemption, { id: redemption.id }, { status, reversedAt });
  }

  private async lock(manager: EntityManager, id: string, version: number): Promise<Coupon> {
    const coupon = await manager.findOne(Coupon, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!coupon) throw notFound();
    if (coupon.version !== version) throw versionConflict();
    return coupon;
  }

  private async scopeOf(
    manager: EntityManager,
    couponId: string,
  ): Promise<{ categoryIds: string[]; productIds: string[] }> {
    const categories = await manager.findBy(CouponCategory, { couponId });
    const products = await manager.findBy(CouponProduct, { couponId });
    return {
      categoryIds: categories.map((c) => c.categoryId),
      productIds: products.map((p) => p.productId),
    };
  }

  private async setScope(
    manager: EntityManager,
    couponId: string,
    categoryIds: string[],
    productIds: string[],
  ): Promise<void> {
    const current = await this.scopeOf(manager, couponId);
    const categories = difference(categoryIds, current.categoryIds);
    const products = difference(productIds, current.productIds);
    await assertExist(manager, Category, categories.added, 'categoryIds');
    await assertExist(manager, Product, products.added, 'productIds');
    const link = <T extends ObjectLiteral>(entity: EntityTarget<T>, rows: object[]) =>
      rows.map((row) => manager.create(entity, row as T));
    // save() and remove(), so the audit log shows what the coupon was limited to.
    await manager.save(
      link(
        CouponCategory,
        categories.added.map((categoryId) => ({ couponId, categoryId })),
      ),
    );
    await manager.remove(
      link(
        CouponCategory,
        categories.removed.map((categoryId) => ({ couponId, categoryId })),
      ),
    );
    await manager.save(
      link(
        CouponProduct,
        products.added.map((productId) => ({ couponId, productId })),
      ),
    );
    await manager.remove(
      link(
        CouponProduct,
        products.removed.map((productId) => ({ couponId, productId })),
      ),
    );
  }

  private async view(manager: EntityManager, id: string): Promise<CouponView> {
    const coupon = await manager.findOneBy(Coupon, { id });
    if (!coupon) throw notFound();
    const { categoryIds, productIds } = await this.scopeOf(manager, id);
    const named = {
      select: { id: true, nameEn: true, nameUr: true },
      order: { nameEn: 'ASC' },
      // A deleted one still limits the coupon until it is taken off.
      withDeleted: true,
    } as const;
    return {
      coupon,
      categories: await manager.find(Category, { ...named, where: { id: In(categoryIds) } }),
      products: await manager.find(Product, { ...named, where: { id: In(productIds) } }),
    };
  }
}

function notFound(): DomainError {
  return DomainError.notFound('Coupon not found');
}

function toDate(value: string | null | undefined): Date | null | undefined {
  return value ? new Date(value) : (value as null | undefined);
}

function difference(wanted: string[], current: string[]) {
  return {
    added: wanted.filter((id) => !current.includes(id)),
    removed: current.filter((id) => !wanted.includes(id)),
  };
}

async function assertExist(
  manager: EntityManager,
  entity: typeof Category | typeof Product,
  ids: string[],
  field: string,
): Promise<void> {
  if (!ids.length) return;
  const found = await manager.countBy<Category | Product>(entity, { id: In(ids) });
  if (found !== ids.length) {
    throw DomainError.invalidField(field, 'isIn', 'Some of these do not exist');
  }
}

function assertTerms(coupon: Coupon, categoryIds: string[], productIds: string[]): void {
  const problems = couponTermsProblems({ ...coupon, categoryIds, productIds });
  if (!problems.length) return;
  throw new DomainError(
    ErrorCode.VALIDATION_FAILED,
    'Some of the coupon\u2019s rules contradict each other',
    HttpStatus.BAD_REQUEST,
    problems.map((field) => ({ field, rules: ['couponTerms'], message: PROBLEM_TEXT[field] })),
  );
}
