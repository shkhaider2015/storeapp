import { DEVICE_SIZES, IMAGE_SIZES } from './image-widths';

it('gives next/image exactly the generated widths', () => {
  expect([...IMAGE_SIZES, ...DEVICE_SIZES]).toEqual([160, 480, 960, 1600]);
  // Next requires every imageSize to be smaller than the smallest deviceSize.
  expect(Math.max(...IMAGE_SIZES)).toBeLessThan(Math.min(...DEVICE_SIZES));
});
