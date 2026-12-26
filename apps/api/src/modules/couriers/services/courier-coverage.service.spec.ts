import { cityKey } from './courier-coverage.service';

describe('cityKey', () => {
  it.each([
    ['Lahore', 'LAHORE'],
    ['D.G. Khan', 'dg khan'],
    ['Dera Ghazi Khan', 'dera-ghazi-khan'],
    ['Mirpur Khas', 'mirpurkhas'],
    ['لاہور', ' لاہور '],
  ])('matches %s and %s', (ours, theirs) => {
    expect(cityKey(ours)).toBe(cityKey(theirs));
  });

  it('keeps different cities apart', () => {
    expect(cityKey('Gujrat')).not.toBe(cityKey('Gujranwala'));
    expect(cityKey('...')).toBe('');
  });
});
