import { categoryMachine } from './category.machine';
import { fulfillmentTaskMachine } from './fulfillment-task.machine';
import { imageMachine } from './image.machine';
import { messageMachine } from './message.machine';
import { orderMachine } from './order.machine';
import { paymentAttemptMachine, paymentMachine } from './payment.machine';
import { productMachine, variantMachine } from './product.machine';
import { returnMachine } from './return.machine';
import { reverseShipmentMachine, shipmentMachine } from './shipment.machine';
import { staffUserMachine } from './staff-user.machine';

export * from './types';
export {
  categoryMachine,
  fulfillmentTaskMachine,
  imageMachine,
  messageMachine,
  orderMachine,
  paymentAttemptMachine,
  paymentMachine,
  productMachine,
  returnMachine,
  reverseShipmentMachine,
  shipmentMachine,
  staffUserMachine,
  variantMachine,
};

/** All machines, for tests and for tooling that lists them. */
export const STATE_MACHINES = [
  orderMachine,
  paymentMachine,
  paymentAttemptMachine,
  fulfillmentTaskMachine,
  shipmentMachine,
  reverseShipmentMachine,
  returnMachine,
  staffUserMachine,
  categoryMachine,
  imageMachine,
  productMachine,
  variantMachine,
  messageMachine,
] as const;
