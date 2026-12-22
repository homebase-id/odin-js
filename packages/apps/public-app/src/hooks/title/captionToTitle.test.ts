import { expect, test } from 'vitest';
import { captionToTitle } from './captionToTitle';

test('a caption becomes a one-line title of at most 60 characters', () => {
  expect(captionToTitle(undefined)).toBe('');
  expect(captionToTitle('  Short\n\ncaption ')).toBe('Short caption');
  expect(
    captionToTitle(
      'Had a wonderful weekend participating in the \nhashtag\n#blackforesthackathon hosted by'
    )
  ).toBe('Had a wonderful weekend participating in the hashtag…');
  expect(captionToTitle('x'.repeat(80))).toBe(`${'x'.repeat(59)}…`);
  expect(captionToTitle('🎉'.repeat(80))).toBe(`${'🎉'.repeat(59)}…`);
});
