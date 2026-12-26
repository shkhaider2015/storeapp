import { ShipmentStatus } from '@storeapp/shared';
import { Space } from 'antd';
import preview from '../../../.storybook/preview';
import { ShipmentStatusTag } from './shipment-status-tag';

/** The status of a shipment, from its booking to its delivery or return. */
const meta = preview.meta({
  title: 'Admin/ShipmentStatusTag',
  component: ShipmentStatusTag,
  tags: ['autodocs'],
  parameters: { surface: 'admin' },
  args: { status: ShipmentStatus.BOOKING_FAILED },
});

export const BookingFailed = meta.story();

export const EveryStatus = meta.story({
  render: () => (
    <Space wrap>
      {Object.values(ShipmentStatus).map((status) => (
        <ShipmentStatusTag key={status} status={status} />
      ))}
    </Space>
  ),
});
