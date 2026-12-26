import { Injectable } from '@nestjs/common';
import {
  isDisposableEmail,
  isWeakAddress,
  PaymentMethod,
  PhoneRiskStatus,
  refusalPercent,
  RiskRules,
  RiskSignal,
  riskScore,
} from '@storeapp/shared';
import type { EntityManager } from 'typeorm';
import { PhoneRiskService } from '../../cod/services/phone-risk.service';
import { type StoreSettings } from '../../settings/store-settings.entity';
import { type Order } from '../entities/order.entity';

export type RiskInput = Pick<
  Order,
  | 'contactPhoneE164'
  | 'contactEmail'
  | 'shipFullName'
  | 'shipCityId'
  | 'shipAddressLine1'
  | 'shipAddressLine2'
  | 'placedIp'
  | 'total'
  | 'paymentMethod'
> & { id?: string };

export interface RiskAssessment {
  riskSignals: RiskSignal[];
  riskScore: number;
  requiresManualReview: boolean;
}

interface Facts {
  earlier: number;
  phone_recent: number;
  ip_recent: number;
  names: number;
  addresses: number;
  city_finished: number;
  city_failed: number;
}

/** The same address typed twice: case, spaces and punctuation do not count. */
const ADDRESS_KEY = `lower(regexp_replace(o.ship_address_line1, '[^[:alnum:]]', '', 'g'))`;

/**
 * Reasons to look at an order before sending it (docs/11-workflows.md §3). They never refuse
 * an order; for cash on delivery, enough of them ask for a manual review.
 */
@Injectable()
export class OrderRiskService {
  constructor(private readonly phones: PhoneRiskService) {}

  async assess(
    manager: EntityManager,
    order: RiskInput,
    settings: Pick<StoreSettings, 'codReviewOrderValue'>,
  ): Promise<RiskAssessment> {
    const profile = await this.phones.find(order.contactPhoneE164, manager);
    const facts = await this.facts(manager, order);
    const limit = settings.codReviewOrderValue;
    const finished = profile ? profile.delivered + profile.refused + profile.returnedRto : 0;

    const checks: [RiskSignal, boolean][] = [
      [RiskSignal.PHONE_BLOCKED, profile?.status === PhoneRiskStatus.BLOCKED],
      [RiskSignal.PHONE_FLAGGED, profile?.status === PhoneRiskStatus.FLAGGED],
      [
        RiskSignal.HIGH_REFUSAL_RATE,
        profile !== null &&
          finished >= RiskRules.REFUSAL_MIN_ORDERS &&
          refusalPercent(profile) >= RiskRules.REFUSAL_PERCENT,
      ],
      [
        RiskSignal.HIGH_VALUE_FIRST_ORDER,
        limit !== null && facts.earlier === 0 && order.total > limit,
      ],
      [RiskSignal.MANY_ORDERS_PHONE, facts.phone_recent + 1 >= RiskRules.MANY_ORDERS],
      [RiskSignal.MANY_ORDERS_IP, facts.ip_recent + 1 >= RiskRules.MANY_ORDERS],
      [
        RiskSignal.CHANGING_DETAILS,
        Math.max(facts.names, facts.addresses) + 1 >= RiskRules.CHANGING_DETAILS,
      ],
      [
        RiskSignal.WEAK_ADDRESS,
        isWeakAddress({
          addressLine1: order.shipAddressLine1,
          addressLine2: order.shipAddressLine2,
        }),
      ],
      [
        RiskSignal.HIGH_REFUSAL_CITY,
        facts.city_finished >= RiskRules.CITY_MIN_ORDERS &&
          facts.city_failed * 100 >= facts.city_finished * RiskRules.CITY_REFUSAL_PERCENT,
      ],
      [
        RiskSignal.DISPOSABLE_EMAIL,
        order.contactEmail !== null && isDisposableEmail(order.contactEmail),
      ],
    ];
    const riskSignals = checks.filter(([, found]) => found).map(([signal]) => signal);
    const score = riskScore(riskSignals);
    return {
      riskSignals,
      riskScore: score,
      requiresManualReview:
        order.paymentMethod === PaymentMethod.COD && score >= RiskRules.REVIEW_SCORE,
    };
  }

  /** Counts over the other orders. */
  private async facts(manager: EntityManager, order: RiskInput): Promise<Facts> {
    const [row] = (await manager.query(
      `SELECT mine.*, city.*,
              (SELECT count(*)::int FROM orders o
                WHERE o.placed_ip = $3::inet AND o.id IS DISTINCT FROM $2::uuid
                  AND o.created_at > now() - make_interval(hours => $7)) AS ip_recent
         FROM (SELECT count(*)::int AS earlier,
                      count(*) FILTER (WHERE o.created_at > now() - make_interval(hours => $7))::int
                        AS phone_recent,
                      count(DISTINCT lower(o.ship_full_name)) FILTER (
                        WHERE o.created_at > now() - make_interval(days => $8)
                          AND lower(o.ship_full_name) <> lower($4))::int AS names,
                      count(DISTINCT ${ADDRESS_KEY}) FILTER (
                        WHERE o.created_at > now() - make_interval(days => $8)
                          AND ${ADDRESS_KEY} <> lower(regexp_replace($5, '[^[:alnum:]]', '', 'g')))::int
                        AS addresses
                 FROM orders o
                WHERE o.contact_phone_e164 = $1 AND o.id IS DISTINCT FROM $2::uuid) mine
        CROSS JOIN (
               SELECT count(*)::int AS city_finished,
                      count(*) FILTER (WHERE o.status IN ('RETURNING', 'RETURNED'))::int AS city_failed
                 FROM orders o
                WHERE o.ship_city_id = $6 AND o.payment_method = 'COD'
                  AND o.status IN ('DELIVERED', 'RETURNING', 'RETURNED')
                  AND o.created_at > now() - make_interval(days => $9)) city`,
      [
        order.contactPhoneE164,
        order.id ?? null,
        order.placedIp,
        order.shipFullName,
        order.shipAddressLine1,
        order.shipCityId,
        RiskRules.MANY_ORDERS_HOURS,
        RiskRules.CHANGING_DETAILS_DAYS,
        RiskRules.CITY_DAYS,
      ],
    )) as [Facts];
    return row;
  }
}
