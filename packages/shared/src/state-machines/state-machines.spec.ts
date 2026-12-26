import { ActorType } from '../enums/actor-type';
import {
  CategoryStatus,
  ImageStatus,
  MessageStatus,
  OrderStatus,
  PaymentStatus,
  ProductStatus,
  StaffUserStatus,
  VariantStatus,
} from '../enums/statuses';
import {
  availableTransitions,
  categoryMachine,
  findTransition,
  imageMachine,
  messageMachine,
  orderMachine,
  paymentAttemptMachine,
  paymentMachine,
  productMachine,
  STATE_MACHINES,
  staffUserMachine,
  variantMachine,
} from './index';

describe.each(STATE_MACHINES.map((m) => [m.name, m] as const))('%s machine', (_name, machine) => {
  const statuses = new Set<string>(machine.statuses);

  it('only uses known statuses', () => {
    for (const t of machine.transitions) {
      expect(statuses).toContain(t.from);
      expect(statuses).toContain(t.to);
    }
    for (const s of [...machine.initial, ...machine.terminal]) expect(statuses).toContain(s);
  });

  it('has one transition per (from, event) pair', () => {
    const keys = machine.transitions.map((t) => `${t.from}:${t.event}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('allows at least one actor on every transition', () => {
    for (const t of machine.transitions) expect(t.actors.length).toBeGreaterThan(0);
  });

  it('can reach every status from an initial status', () => {
    const reached = new Set<string>(machine.initial);
    let grew = true;
    while (grew) {
      grew = false;
      for (const t of machine.transitions) {
        if (reached.has(t.from) && !reached.has(t.to)) {
          reached.add(t.to);
          grew = true;
        }
      }
    }
    expect([...statuses].filter((s) => !reached.has(s))).toEqual([]);
  });

  it('has no way out of terminal statuses, and a way out of every other status', () => {
    for (const s of machine.statuses) {
      const outgoing = machine.transitions.filter((t) => t.from === s);
      if ((machine.terminal as readonly string[]).includes(s)) expect(outgoing).toEqual([]);
      else expect(outgoing.length).toBeGreaterThan(0);
    }
  });
});

describe('order machine rules', () => {
  const S = OrderStatus;

  it('lets ADMIN cancel only before HANDED_TO_COURIER', () => {
    const after = [
      S.HANDED_TO_COURIER,
      S.IN_TRANSIT,
      S.OUT_FOR_DELIVERY,
      S.DELIVERED,
      S.DELIVERY_FAILED,
      S.RETURNING,
      S.RETURNED,
    ];
    for (const s of after) expect(findTransition(orderMachine, s, 'CANCEL')).toBeUndefined();
    expect(findTransition(orderMachine, S.READY_FOR_COURIER, 'CANCEL')?.to).toBe(S.CANCELLED);
  });

  it('lets customers cancel only before confirmation', () => {
    const customerCancels = orderMachine.transitions
      .filter((t) => t.to === S.CANCELLED && t.actors.includes(ActorType.CUSTOMER))
      .map((t) => t.from)
      .sort();
    expect(customerCancels).toEqual([S.PENDING_CONFIRMATION, S.PENDING_PAYMENT]);
  });

  it('sends a verification mismatch back to picking', () => {
    expect(findTransition(orderMachine, S.VERIFYING, 'VERIFY_MISMATCH')?.to).toBe(S.PICKING);
  });

  it('sends an order whose items staff changed back to CONFIRMED, only before the handover', () => {
    const restarts = orderMachine.transitions.filter((t) => t.event === 'EDIT_RESTART');
    expect(restarts.map((t) => t.from).sort()).toEqual(
      [S.PICKING, S.PICKED, S.VERIFYING, S.VERIFIED, S.PACKING, S.READY_FOR_COURIER].sort(),
    );
    for (const t of restarts) {
      expect(t.to).toBe(S.CONFIRMED);
      expect(t.actors).toEqual([ActorType.STAFF]);
    }
  });

  it('does not let a customer confirm an order', () => {
    expect(
      availableTransitions(orderMachine, S.PENDING_CONFIRMATION, ActorType.CUSTOMER).map(
        (t) => t.event,
      ),
    ).toEqual(['CANCEL_BY_CUSTOMER']);
  });
});

describe('late payments', () => {
  it('restore an order only from CANCELLED, never by staff or the customer', () => {
    const restores = orderMachine.transitions.filter((t) => t.from === OrderStatus.CANCELLED);
    expect(restores.map((t) => [t.event, t.to])).toEqual([
      ['LATE_PAYMENT_RESTORED', OrderStatus.PENDING_CONFIRMATION],
    ]);
    expect(restores[0]!.actors).not.toContain(ActorType.STAFF);
    expect(restores[0]!.actors).not.toContain(ActorType.CUSTOMER);
  });

  it('count on an attempt we had given up', () => {
    for (const from of ['FAILED', 'EXPIRED', 'CANCELLED'] as const) {
      expect(findTransition(paymentAttemptMachine, from, 'LATE_CONFIRMATION')?.to).toBe(
        'SUCCEEDED',
      );
    }
  });
});

describe('payment machine rules', () => {
  it('never marks a COD order PAID', () => {
    expect(
      availableTransitions(paymentMachine, PaymentStatus.COD_PENDING).map((t) => t.to),
    ).not.toContain(PaymentStatus.PAID);
  });
});

describe('staff user machine rules', () => {
  const S = StaffUserStatus;

  it('activates an invitee only by accepting the invite', () => {
    const toActive = staffUserMachine.transitions.filter(
      (t) => t.from === S.INVITED && t.to === S.ACTIVE,
    );
    expect(toActive.map((t) => t.event)).toEqual(['ACCEPT_INVITE']);
  });

  it('can deactivate from every other status and reactivate afterwards', () => {
    expect(findTransition(staffUserMachine, S.ACTIVE, 'DEACTIVATE')?.to).toBe(S.DEACTIVATED);
    expect(findTransition(staffUserMachine, S.INVITED, 'DEACTIVATE')?.to).toBe(S.DEACTIVATED);
    expect(findTransition(staffUserMachine, S.DEACTIVATED, 'REACTIVATE')?.to).toBe(S.ACTIVE);
    expect(findTransition(staffUserMachine, S.DEACTIVATED, 'REACTIVATE_INVITE')?.to).toBe(
      S.INVITED,
    );
  });

  it('is changed by staff only', () => {
    for (const t of staffUserMachine.transitions) expect(t.actors).toEqual([ActorType.STAFF]);
  });
});

describe('category machine', () => {
  it('publishes and unpublishes, by staff only', () => {
    const S = CategoryStatus;
    expect(findTransition(categoryMachine, S.DRAFT, 'PUBLISH')?.to).toBe(S.PUBLISHED);
    expect(findTransition(categoryMachine, S.PUBLISHED, 'UNPUBLISH')?.to).toBe(S.DRAFT);
    expect(findTransition(categoryMachine, S.DRAFT, 'UNPUBLISH')).toBeUndefined();
    expect(findTransition(categoryMachine, S.PUBLISHED, 'PUBLISH')).toBeUndefined();
    for (const t of categoryMachine.transitions) expect(t.actors).toEqual([ActorType.STAFF]);
  });
});

describe('image machine', () => {
  it('goes through processing, by jobs only', () => {
    const S = ImageStatus;
    expect(findTransition(imageMachine, S.PENDING, 'START')?.to).toBe(S.PROCESSING);
    expect(findTransition(imageMachine, S.PROCESSING, 'COMPLETE')?.to).toBe(S.READY);
    expect(findTransition(imageMachine, S.PROCESSING, 'FAIL')?.to).toBe(S.FAILED);
    expect(findTransition(imageMachine, S.PENDING, 'FAIL')?.to).toBe(S.FAILED);
    expect(findTransition(imageMachine, S.PENDING, 'COMPLETE')).toBeUndefined();
    for (const t of imageMachine.transitions) expect(t.actors).toEqual([ActorType.JOB]);
  });
});

describe('product machines', () => {
  it('publishes, archives and restores products, by staff only', () => {
    const S = ProductStatus;
    expect(findTransition(productMachine, S.DRAFT, 'PUBLISH')?.to).toBe(S.PUBLISHED);
    expect(findTransition(productMachine, S.PUBLISHED, 'UNPUBLISH')?.to).toBe(S.DRAFT);
    expect(findTransition(productMachine, S.PUBLISHED, 'ARCHIVE')?.to).toBe(S.ARCHIVED);
    expect(findTransition(productMachine, S.ARCHIVED, 'RESTORE')?.to).toBe(S.DRAFT);
    // Back on sale only through DRAFT, where the publishing checks run.
    expect(findTransition(productMachine, S.ARCHIVED, 'PUBLISH')).toBeUndefined();
    for (const t of productMachine.transitions) expect(t.actors).toEqual([ActorType.STAFF]);
  });

  it('disables and enables variants, by staff only', () => {
    const S = VariantStatus;
    expect(findTransition(variantMachine, S.ACTIVE, 'DISABLE')?.to).toBe(S.DISABLED);
    expect(findTransition(variantMachine, S.DISABLED, 'ENABLE')?.to).toBe(S.ACTIVE);
    for (const t of variantMachine.transitions) expect(t.actors).toEqual([ActorType.STAFF]);
  });
});

describe('message machine', () => {
  it('takes a delivery report before the send was recorded, and ignores late ones', () => {
    expect(findTransition(messageMachine, MessageStatus.QUEUED, 'DELIVER')?.to).toBe('DELIVERED');
    expect(findTransition(messageMachine, MessageStatus.DELIVERED, 'SEND')).toBeUndefined();
    expect(findTransition(messageMachine, MessageStatus.DELIVERED, 'FAIL')).toBeUndefined();
  });
});
