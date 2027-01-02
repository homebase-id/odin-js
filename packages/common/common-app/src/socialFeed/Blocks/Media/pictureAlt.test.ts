import type { PostContent } from '@homebase-id/js-lib/public';
import { expect, test } from 'vitest';
import { pictureAlt } from './pictureAlt';

const of = (content: object) => pictureAlt({ type: 'Media', ...content } as PostContent);

test('a picture is described by a short caption, on one line', () => {
  expect(of({ caption: '  Out on\nthe   hills ' })).toBe('Out on the hills');
  expect(of({ caption: 'x'.repeat(120) })).toBe('x'.repeat(120));
});

test('a picture is decoration without one, or when it is too long to describe it', () => {
  expect(of({ caption: 'x'.repeat(121) })).toBe('');
  expect(of({ caption: '' })).toBe('');
  expect(of({})).toBe('');
});
