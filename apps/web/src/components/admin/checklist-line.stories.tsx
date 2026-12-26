import { type Schema } from '@storeapp/api-client';
import { type ComponentProps, useState } from 'react';
import preview from '../../../.storybook/preview';
import { ChecklistLine } from './checklist-line';

const line: Schema<'TaskLineDto'> = {
  itemId: 'item-1',
  orderItemId: 'order-item-1',
  sku: 'SHIRT-NAVY-M',
  barcode: '8961234567890',
  nameEn: 'Cotton shirt',
  nameUr: 'سوتی قمیض',
  options: [
    { nameEn: 'Size', nameUr: 'سائز', labelEn: 'Medium', labelUr: 'درمیانہ', unit: null },
  ] as Schema<'TaskLineDto'>['options'],
  image: null,
  quantityExpected: 3,
  quantityChecked: 1,
  issue: null,
  issueNote: null,
  previous: null,
};

function Example(props: ComponentProps<typeof ChecklistLine>) {
  const [checked, setChecked] = useState(props.line.quantityChecked);
  return (
    <ul>
      <ChecklistLine
        {...props}
        line={{ ...props.line, quantityChecked: checked }}
        onCheck={props.onCheck && setChecked}
      />
    </ul>
  );
}

/** One product on the list of a picker, verifier or packer. */
const meta = preview.meta({
  title: 'Admin/ChecklistLine',
  component: ChecklistLine,
  tags: ['autodocs'],
  parameters: { surface: 'admin' },
  render: (args) => <Example {...args} />,
  args: { line, onCheck: () => undefined },
});

export const Several = meta.story();

export const One = meta.story({ args: { line: { ...line, quantityExpected: 1 } } });

export const SentBack = meta.story({
  args: {
    line: { ...line, quantityChecked: 0, previous: { reason: 'MISMATCH_WRONG_ITEM', note: null } },
  },
});

export const WithProblem = meta.story({
  args: { disabled: true, line: { ...line, issue: 'OUT_OF_STOCK' } },
});

export const ReadOnly = meta.story({ args: { onCheck: undefined } });
