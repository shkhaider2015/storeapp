import layout from '../../../.storybook/story-layout.module.scss';
import preview from '../../../.storybook/preview';
import { SearchBox } from './search-box';

/** Suggestions come from the API, so in Storybook the field stays without them. */
const meta = preview.meta({
  title: 'Store/SearchBox',
  component: SearchBox,
  tags: ['autodocs'],
  render: () => (
    <div className={layout.narrow}>
      <SearchBox />
    </div>
  ),
});

export const Default = meta.story();
