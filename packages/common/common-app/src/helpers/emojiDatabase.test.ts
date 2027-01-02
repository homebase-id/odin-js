import { Database } from 'emoji-picker-element';
import { expect, it, vi } from 'vitest';
import { emojiDatabase } from '../index';

vi.hoisted(() => vi.stubGlobal('window', { location: { hostname: 'sam.example', pathname: '/' } }));
const ready = vi.hoisted(() => vi.fn(async () => {}));
// The real one fetches its list as soon as it is made
vi.mock('emoji-picker-element', () => ({
  Picker: class {},
  Database: vi.fn(
    class {
      ready = ready;
    }
  ),
}));

it('makes one list of emoji, our own, and only when it is asked for', async () => {
  expect(Database).not.toHaveBeenCalled();

  ready.mockRejectedValueOnce(new Error('offline'));
  const failed = await emojiDatabase();
  await vi.waitFor(async () => expect(await emojiDatabase()).not.toBe(failed));

  expect(await emojiDatabase()).toBe(await emojiDatabase());
  expect(vi.mocked(Database).mock.calls).toEqual(
    Array(2).fill([{ dataSource: '/emoji/emoji-data.json' }])
  );
});
