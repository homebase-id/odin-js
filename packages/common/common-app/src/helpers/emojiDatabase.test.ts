import { expect, it, vi } from 'vitest';

const made = vi.hoisted(() => {
  vi.stubGlobal('window', { location: { hostname: 'sam.example', pathname: '/' } });
  return [] as unknown[];
});
// The real one fetches its list as soon as it is made
vi.mock('emoji-picker-element', () => ({
  Database: class {
    constructor(options: unknown) {
      made.push(options);
    }
  },
}));

it('makes one list of emoji, our own, and only when it is asked for', async () => {
  const { emojiDatabase } = await import('../index');
  expect(made).toEqual([]);

  expect(emojiDatabase()).toBe(emojiDatabase());
  expect(made).toEqual([{ dataSource: '/emoji/emoji-data.json' }]);
});
