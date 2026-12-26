import { CourierCode } from '@storeapp/shared';
import { DEFAULT_CITIES } from '../../../../database/seeds/cities.seed';
import {
  type CourierCity,
  type CourierProvider,
  NO_CAPABILITIES,
} from '../courier-provider.interface';

/**
 * A courier for development and tests: it serves the cities we seed, with cash on delivery.
 * Tests set `cities` to another list, or `unreachable` to see a courier that is down.
 */
export class MockCourierProvider implements CourierProvider {
  readonly code = CourierCode.MOCK;
  readonly capabilities = { ...NO_CAPABILITIES, bookingUpdate: true, reattempt: true };
  cities: CourierCity[] | null = null;
  unreachable = false;

  constructor(readonly configured: boolean) {}

  listServiceableCities(): Promise<CourierCity[]> {
    if (this.unreachable) return Promise.reject(new Error('Mock courier is unreachable'));
    const seeded = Object.values(DEFAULT_CITIES)
      .flat()
      .map(([name], i) => ({ code: `MCK-${i + 1}`, name, codAvailable: true }));
    return Promise.resolve(this.cities ?? seeded);
  }
}
