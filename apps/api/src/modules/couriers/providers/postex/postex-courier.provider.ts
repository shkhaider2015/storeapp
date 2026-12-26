import { CourierCode } from '@storeapp/shared';
import { type CourierProvider, NO_CAPABILITIES } from '../courier-provider.interface';
import { courierNotConfigured } from '../not-configured';

/**
 * Placeholder for PostEx: its API documentation is not available yet, so nothing about it is
 * assumed here (phase L2; docs/07-integrations.md §2 lists the open questions).
 */
export class PostExCourierProvider implements CourierProvider {
  readonly code = CourierCode.POSTEX;
  readonly configured = false;
  readonly capabilities = NO_CAPABILITIES;
  listServiceableCities = courierNotConfigured;
  bookShipment = courierNotConfigured;
  getLabel = courierNotConfigured;
  cancelShipment = courierNotConfigured;
  updateBooking = courierNotConfigured;
}
