import layout from '../../../.storybook/story-layout.module.scss';
import preview from '../../../.storybook/preview';
import { TrackLookupForm } from './track-lookup-form';

const meta = preview.meta({
  title: 'Store/TrackLookupForm',
  component: TrackLookupForm,
  tags: ['autodocs'],
  render: function Render() {
    return (
      <div className={layout.narrow}>
        <TrackLookupForm />
      </div>
    );
  },
});

export const Default = meta.story();
