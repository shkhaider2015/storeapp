import { Serviceability } from '@storeapp/shared';
import { Space } from 'antd';
import preview from '../../../.storybook/preview';
import { ServiceabilityTag } from './serviceability-tag';

/** Whether a courier delivers an order to its city. */
const meta = preview.meta({
  title: 'Admin/ServiceabilityTag',
  component: ServiceabilityTag,
  tags: ['autodocs'],
  parameters: { surface: 'admin' },
  args: { value: Serviceability.SERVED },
});

export const Served = meta.story();

export const CodNotAvailable = meta.story({ args: { value: Serviceability.COD_NOT_AVAILABLE } });

export const Every = meta.story({
  render: () => (
    <Space wrap>
      {Object.values(Serviceability).map((value) => (
        <ServiceabilityTag key={value} value={value} />
      ))}
    </Space>
  ),
});
