import {
  IMAGE_PURPOSE_RULES,
  IMAGE_RENDITION_NAMES,
  IMAGE_RENDITIONS,
  ImagePurpose,
  pickRendition,
  renditionsForWidth,
  STAFF_IMAGE_PURPOSES,
} from './images';

describe('renditionsForWidth', () => {
  it.each([
    [64, ['thumb']],
    [160, ['thumb']],
    [479, ['thumb']],
    [480, ['thumb', 'small']],
    [700, ['thumb', 'small']],
    [960, ['thumb', 'small', 'medium']],
    [1599, ['thumb', 'small', 'medium']],
    [1600, ['thumb', 'small', 'medium', 'large']],
    [6000, ['thumb', 'small', 'medium', 'large']],
  ])('an original %i px wide gets %j (never upscaled)', (width, names) => {
    expect(renditionsForWidth(width).map((r) => r.name)).toEqual(names);
  });
});

describe('pickRendition', () => {
  const all = [{ width: 960 }, { width: 160 }, { width: 1600 }, { width: 480 }];

  it.each([
    [1, 160],
    [160, 160],
    [161, 480],
    [500, 960],
    [1600, 1600],
    [3840, 1600],
  ])('a %i px slot loads the %i px rendition', (slot, expected) => {
    expect(pickRendition(all, slot)?.width).toBe(expected);
  });

  it('falls back to the widest one of a small original', () => {
    expect(pickRendition([{ width: 160 }, { width: 480 }], 960)?.width).toBe(480);
  });

  it('returns nothing without renditions', () => {
    expect(pickRendition([], 480)).toBeUndefined();
  });
});

it('lists the renditions narrowest first', () => {
  expect(IMAGE_RENDITIONS.map((r) => r.name)).toEqual(IMAGE_RENDITION_NAMES);
  const widths = IMAGE_RENDITIONS.map((r) => r.maxWidth);
  expect(widths).toEqual([...widths].sort((a, b) => a - b));
});

it('has rules for every purpose; staff never upload return evidence', () => {
  expect(Object.keys(IMAGE_PURPOSE_RULES).sort()).toEqual(Object.values(ImagePurpose).sort());
  expect(STAFF_IMAGE_PURPOSES).not.toContain(ImagePurpose.RETURN_EVIDENCE);
});
