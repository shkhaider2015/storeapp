import { FulfillmentTaskStatus, OrderStatus } from '../enums/statuses';
import { findTransition, fulfillmentTaskMachine, orderMachine } from '../state-machines';
import { FulfillmentStage, isChecklistComplete, matchesScan, STAGE_RULES } from './fulfillment';

describe('stage rules', () => {
  it.each(Object.values(FulfillmentStage))('%s moves its order through the machine', (stage) => {
    const rules = STAGE_RULES[stage];
    const to = (from: OrderStatus, event: string) => findTransition(orderMachine, from, event)?.to;
    expect(to(rules.waiting, rules.claim)).toBe(rules.working);
    expect(to(rules.working, rules.release)).toBe(rules.waiting);
    expect(to(rules.working, 'HOLD')).toBe(OrderStatus.ON_HOLD);
    expect(to(OrderStatus.ON_HOLD, rules.resume)).toBe(rules.working);
    expect(to(rules.working, 'EDIT_RESTART')).toBe(OrderStatus.CONFIRMED);
  });

  it('hands an order from stage to stage', () => {
    const { PICK, VERIFY, PACK } = STAGE_RULES;
    expect(findTransition(orderMachine, PICK.working, PICK.complete)?.to).toBe(VERIFY.waiting);
    expect(findTransition(orderMachine, VERIFY.working, VERIFY.complete)?.to).toBe(PACK.waiting);
    expect(findTransition(orderMachine, PACK.working, PACK.complete)?.to).toBe(
      OrderStatus.READY_FOR_COURIER,
    );
  });
});

describe('fulfillment task machine', () => {
  const T = FulfillmentTaskStatus;
  const to = (from: FulfillmentTaskStatus, event: string) =>
    findTransition(fulfillmentTaskMachine, from, event)?.to;

  it('gives a held task back to whoever had it, or to the queue', () => {
    expect(to(T.WAITING, 'HOLD')).toBe(T.BLOCKED);
    expect(to(T.CLAIMED, 'HOLD')).toBe(T.BLOCKED);
    expect(to(T.BLOCKED, 'RESUME')).toBe(T.CLAIMED);
    expect(to(T.BLOCKED, 'REQUEUE')).toBe(T.WAITING);
  });

  it('cannot be claimed twice or finished by nobody', () => {
    expect(to(T.CLAIMED, 'CLAIM')).toBeUndefined();
    expect(to(T.WAITING, 'COMPLETE')).toBeUndefined();
    expect(to(T.BLOCKED, 'COMPLETE')).toBeUndefined();
  });
});

describe('matchesScan', () => {
  const codes = { sku: 'SHIRT-M', barcode: '8964000123456' };
  it.each([
    ['SHIRT-M', true],
    [' shirt-m ', true],
    ['8964000123456', true],
    ['SHIRT-L', false],
    ['', false],
    ['   ', false],
  ])('%j → %s', (scanned, expected) => expect(matchesScan(scanned, codes)).toBe(expected));

  it('works without a barcode', () => {
    expect(matchesScan('8964000123456', { sku: 'A', barcode: null })).toBe(false);
  });
});

describe('isChecklistComplete', () => {
  it.each([
    [[[2, 2]], true],
    [
      [
        [2, 2],
        [1, 0],
      ],
      false,
    ],
    [[[2, 1]], false],
    [[], false],
  ])('%j → %s', (rows, expected) => {
    const items = (rows as number[][]).map(([quantityExpected, quantityChecked]) => ({
      quantityExpected: quantityExpected!,
      quantityChecked: quantityChecked!,
    }));
    expect(isChecklistComplete(items)).toBe(expected);
  });
});
