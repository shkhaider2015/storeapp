import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { type CodProblem, ErrorCode, type Locale, PaymentMethod } from '@storeapp/shared';
import { DomainError } from '../../../core/http/domain-error';
import { TransactionService } from '../../../core/state-machine/transaction.service';
import { type CartOwner, CartService } from '../../cart/services/cart.service';
import { codProblem } from '../../cod/services/cod-rules';
import { PhoneRiskService } from '../../cod/services/phone-risk.service';
import { CouponsService } from '../../coupons/services/coupons.service';
import { type Customer } from '../../customers/entities/customer.entity';
import { CustomersService } from '../../customers/services/customers.service';
import { City } from '../../geography/entities/city.entity';
import { InventoryService } from '../../inventory/services/inventory.service';
import { actorOf } from '../../orders/services/customer-orders.service';
import {
  codNotAvailable,
  OrderPaymentsService,
} from '../../orders/services/order-payments.service';
import {
  type NewOrder,
  OrderPlacementService,
} from '../../orders/services/order-placement.service';
import { OrderQueryService, type OrderView } from '../../orders/services/order-query.service';
import { ReservationsService } from '../../orders/services/reservations.service';
import { PaymentGateway } from '../../payments/services/payment-gateway.service';
import { PricingService, type Quote, type QuoteRequest } from '../../pricing/pricing.service';
import { SettingsService } from '../../settings/settings.service';
import { PhoneProofService } from './phone-proof.service';

export interface CheckoutChoices {
  cityId: string | null;
  paymentMethod: PaymentMethod | null;
  phoneE164: string | null;
  phoneVerificationToken: string | null;
}

export interface PaymentMethodOffer {
  method: PaymentMethod;
  available: boolean;
  /** Why cash on delivery is not. */
  problem: CodProblem | null;
  /** Paisa on top of the order. */
  fee: number;
}

export interface CheckoutQuote {
  quote: Quote;
  paymentMethods: PaymentMethodOffer[];
  phoneVerified: boolean;
  canPlaceOrder: boolean;
}

export interface PlaceOrderInput {
  locale: Locale;
  paymentMethod: PaymentMethod;
  fullName: string;
  phoneE164: string;
  email: string | null;
  address: {
    phoneE164: string | null;
    cityId: string;
    area: string | null;
    addressLine1: string;
    addressLine2: string | null;
    landmark: string | null;
    postalCode: string | null;
  };
  customerNote: string | null;
  /** What the customer saw and agreed to. */
  expectedTotal: number;
  phoneVerificationToken: string | null;
}

export interface PlacedOrder {
  view: OrderView;
  /** The gateway's page; null for cash on delivery, or when the gateway did not open one. */
  redirectUrl: string | null;
}

/**
 * From a cart to an order (docs/11-workflows.md §1). The quote only informs; placing the
 * order checks and calculates everything again, with the coupon and the stock locked.
 */
@Injectable()
export class CheckoutService {
  private readonly logger = new Logger(CheckoutService.name);

  constructor(
    private readonly tx: TransactionService,
    private readonly carts: CartService,
    private readonly customers: CustomersService,
    private readonly proofs: PhoneProofService,
    private readonly pricing: PricingService,
    private readonly settings: SettingsService,
    private readonly gateway: PaymentGateway,
    private readonly phones: PhoneRiskService,
    private readonly coupons: CouponsService,
    private readonly inventory: InventoryService,
    private readonly placement: OrderPlacementService,
    private readonly payments: OrderPaymentsService,
    private readonly orders: OrderQueryService,
    private readonly reservations: ReservationsService,
  ) {}

  async quote(owner: CartOwner, choices: CheckoutChoices): Promise<CheckoutQuote> {
    const { cityId, paymentMethod, phoneE164, phoneVerificationToken } = choices;
    const { lines, couponCode } = await this.carts.checkout(owner);
    const customer = await this.customerOf(owner);
    const settings = await this.settings.get();
    const phoneVerified =
      phoneE164 !== null && this.proofs.isProved(phoneE164, phoneVerificationToken, customer);
    // What we know about a number is only for whoever proved it: not that it used a coupon,
    // and not that it is blocked.
    const provedPhone = phoneVerified ? phoneE164 : null;
    const request: QuoteRequest = {
      lines,
      couponCode,
      cityId,
      paymentMethod,
      customerId: owner.customerId,
      phoneE164: provedPhone,
    };
    const quote = await this.pricing.quote(request);
    // The total may differ with cash on delivery: its fee, and coupons for online payments.
    const withCod =
      paymentMethod === PaymentMethod.COD || settings.codMaxOrderValue === null
        ? quote
        : await this.pricing.quote({ ...request, paymentMethod: PaymentMethod.COD });
    const problem = codProblem(settings, {
      amount: withCod.total,
      blocked: provedPhone !== null && (await this.phones.isBlocked(provedPhone)),
    });
    const paymentMethods: PaymentMethodOffer[] = [
      {
        method: PaymentMethod.ONLINE,
        available: this.canPayOnline(quote.total - quote.codFee),
        problem: null,
        fee: 0,
      },
      { method: PaymentMethod.COD, available: problem === null, problem, fee: settings.codFee },
    ];
    return {
      quote,
      paymentMethods,
      phoneVerified,
      canPlaceOrder:
        phoneVerified &&
        cityId !== null &&
        lines.length > 0 &&
        quote.lines.every((line) => line.problem === null) &&
        !quote.coupon?.problem &&
        paymentMethods.some((offer) => offer.method === paymentMethod && offer.available),
    };
  }

  async place(
    owner: CartOwner,
    input: PlaceOrderInput,
    client: { ip: string | null; userAgent: string | null },
  ): Promise<PlacedOrder> {
    const customer = await this.customerOf(owner);
    const { phoneE164, paymentMethod, address } = input;
    if (!this.proofs.isProved(phoneE164, input.phoneVerificationToken, customer)) {
      throw new DomainError(
        ErrorCode.PHONE_NOT_VERIFIED,
        'Confirm the phone number with a code first',
        HttpStatus.FORBIDDEN,
      );
    }
    const cart = await this.carts.checkout(owner);
    if (!cart.lines.length) {
      throw DomainError.conflict(ErrorCode.CART_EMPTY, 'The cart is empty');
    }
    // A guest who proved the number of an account finds the order there after signing in.
    const customerId =
      owner.customerId ?? (await this.customers.findByIdentifier({ phoneE164 }))?.id ?? null;
    const settings = await this.settings.get();

    const { order, items, attempt } = await this.tx.run(async (tx) => {
      const { manager } = tx;
      // Lock order (docs/conventions/backend.md): coupon, then variants by id.
      if (cart.couponCode) await this.coupons.lockByCode(manager, cart.couponCode);
      await this.inventory.lock(
        manager,
        cart.lines.map((line) => line.variantId),
      );
      const quote = await this.pricing.quote(
        {
          lines: cart.lines,
          couponCode: cart.couponCode,
          cityId: address.cityId,
          paymentMethod,
          customerId,
          phoneE164,
        },
        manager,
      );
      assertOrderable(quote);
      if (quote.total !== input.expectedTotal) {
        throw DomainError.conflict(
          ErrorCode.TOTAL_CHANGED,
          'The total has changed. Check it and place the order again.',
          [{ field: 'expectedTotal', message: String(quote.total) }],
        );
      }
      if (paymentMethod === PaymentMethod.COD) {
        const blocked = await this.phones.isBlocked(phoneE164, manager);
        const problem = codProblem(settings, { amount: quote.total, blocked });
        if (problem) throw codNotAvailable(problem);
      } else if (!this.canPayOnline(quote.total)) {
        throw new DomainError(
          ErrorCode.PAYMENT_PROVIDER_FAILED,
          'Paying online is not possible for this order',
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }
      const city = await manager.findOneByOrFail(City, { id: address.cityId });
      const newOrder: NewOrder = {
        quote,
        customerId,
        locale: input.locale,
        paymentMethod,
        contact: { name: input.fullName, phoneE164, email: input.email },
        address: { ...address, phoneE164: address.phoneE164 ?? phoneE164, city },
        customerNote: input.customerNote,
        ip: client.ip,
        userAgent: client.userAgent?.slice(0, 500) ?? null,
      };
      return this.placement.place(tx, newOrder, settings, actorOf({ customerId }));
    });

    // The order exists now: whatever goes wrong from here on must not look like a failure.
    await this.attempt('clear the cart', cart.clear);
    let redirectUrl: string | null = null;
    if (attempt) {
      await this.reservations.hold(order.id, items, order.reservationExpiresAt!);
      redirectUrl =
        (await this.attempt('open the payment page', () =>
          this.payments.openPage(order, attempt),
        )) ?? null;
    }
    return { view: await this.orders.view(await this.orders.get(order.id)), redirectUrl };
  }

  private canPayOnline(total: number): boolean {
    return this.gateway.available && total > 0;
  }

  private async customerOf({ customerId }: CartOwner): Promise<Customer | null> {
    return customerId ? this.customers.findById(customerId) : null;
  }

  private async attempt<T>(what: string, work: () => Promise<T>): Promise<T | undefined> {
    try {
      return await work();
    } catch (err) {
      this.logger.error({ err }, `The order is placed, but could not ${what}`);
      Sentry.captureException(err);
      return undefined;
    }
  }
}

/** Every line can be bought and the coupon still works. */
function assertOrderable(quote: Quote): void {
  const problems = quote.lines.filter((line) => line.problem !== null);
  if (problems.length) {
    throw DomainError.conflict(
      ErrorCode.CART_NOT_ORDERABLE,
      'Some items in the cart cannot be ordered',
      problems.map(({ variantId, problem }) => ({ field: 'lines', variantId, message: problem! })),
    );
  }
  const problem = quote.coupon?.problem;
  if (problem) throw DomainError.conflict(problem, 'The coupon cannot be used for this order');
}
