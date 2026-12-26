import { Space } from 'antd';
import preview from '../../../.storybook/preview';
import { DocumentButtons, LabelButton } from './paper-buttons';

/** What is printed for an order. The files come from the API, which Storybook does not have. */
const meta = preview.meta({
  title: 'Admin/PaperButtons',
  component: DocumentButtons,
  tags: ['autodocs'],
  parameters: { surface: 'admin' },
  args: { orderId: 'order-1', locale: 'en' },
});

export const Documents = meta.story();

export const ForAnUrduCustomer = meta.story({ args: { locale: 'ur' } });

export const WithLabel = meta.story({
  render: (args) => (
    <Space wrap>
      <LabelButton shipmentId="shipment-1" />
      <DocumentButtons {...args} />
    </Space>
  ),
});
