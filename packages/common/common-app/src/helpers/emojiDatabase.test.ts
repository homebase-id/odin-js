import { Database } from 'emoji-picker-element';
import { expect, it, vi } from 'vitest';
import { emojiDatabase } from '../index';

vi.hoisted(() => vi.stubGlobal('window', { location: { hostname: 'sam.example', pathname: '/' } }));
// The real one fetches its list as soon as it is made
vi.mock('emoji-picker-element', () => ({ Picker: class {}, Database: vi.fn(class {}) }));

it('makes one list of emoji, our own, and only when it is asked for', () => {
  expect(Database).not.toHaveBeenCalled();

  expect(emojiDatabase()).toBe(emojiDatabase());
  expect(Database).toHaveBeenCalledExactlyOnceWith({ dataSource: '/emoji/emoji-data.json' });
});
