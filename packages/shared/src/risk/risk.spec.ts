import {
  isDisposableEmail,
  isWeakAddress,
  refusalPercent,
  RiskRules,
  RiskSignal,
  riskScore,
} from './risk';

describe('COD risk', () => {
  it.each([
    [{ delivered: 0, refused: 0, returnedRto: 0 }, 0],
    [{ delivered: 7, refused: 2, returnedRto: 1 }, 30],
    [{ delivered: 0, refused: 1, returnedRto: 0 }, 100],
  ])('counts refusals %#', (counts, percent) => {
    expect(refusalPercent(counts)).toBe(percent);
  });

  it('needs a review for a flagged phone alone, but not for one weak sign', () => {
    expect(riskScore([])).toBe(0);
    expect(riskScore([RiskSignal.PHONE_FLAGGED])).toBeGreaterThanOrEqual(RiskRules.REVIEW_SCORE);
    expect(riskScore([RiskSignal.WEAK_ADDRESS])).toBeLessThan(RiskRules.REVIEW_SCORE);
    expect(
      riskScore([RiskSignal.HIGH_VALUE_FIRST_ORDER, RiskSignal.WEAK_ADDRESS]),
    ).toBeGreaterThanOrEqual(RiskRules.REVIEW_SCORE);
  });

  it.each([
    ['House 12, Street 4', null, false],
    ['مکان نمبر ۱۲، گلی ۴', null, false],
    ['Near the big mosque', 'Plot 7', false],
    ['Near the big mosque', null, true],
    ['House 1', null, true],
  ])('judges the address %s', (addressLine1, addressLine2, weak) => {
    expect(isWeakAddress({ addressLine1, addressLine2 })).toBe(weak);
  });

  it('knows throwaway mailboxes', () => {
    expect(isDisposableEmail('a@Mailinator.com')).toBe(true);
    expect(isDisposableEmail('a@gmail.com')).toBe(false);
  });
});
