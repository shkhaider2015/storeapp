import { CodProblem } from '@storeapp/shared';
import { type StoreSettings } from '../../settings/store-settings.entity';

/**
 * Why an order cannot be paid on delivery, or null when it can. `amount` is what the courier
 * would collect; `blocked` is false for a phone nobody has proved to own yet.
 */
export function codProblem(
  settings: Pick<StoreSettings, 'codEnabled' | 'codMaxOrderValue'>,
  { amount, blocked }: { amount: number; blocked: boolean },
): CodProblem | null {
  if (!settings.codEnabled) return CodProblem.DISABLED;
  if (settings.codMaxOrderValue !== null && amount > settings.codMaxOrderValue) {
    return CodProblem.OVER_MAX_VALUE;
  }
  return blocked ? CodProblem.NOT_AVAILABLE : null;
}
