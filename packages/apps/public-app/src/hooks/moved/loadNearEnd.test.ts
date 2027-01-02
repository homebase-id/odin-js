import { expect, it, vi } from 'vitest';
import { loadNearEnd } from './loadNearEnd';

vi.stubGlobal('requestAnimationFrame', (next: () => void) => next());
const rowAt = (scrollLeft: number) =>
  ({ scrollWidth: 3000, clientWidth: 1000, scrollLeft }) as HTMLElement;

/** Whether the row is free to scroll while what it asked for hasn't come */
const goesOn = async (scrollLeft: number, loadMore: () => Promise<unknown>) => {
  let isDone = false;
  loadNearEnd(rowAt(scrollLeft), loadMore).then(() => (isDone = true));
  await new Promise((resolve) => setTimeout(resolve));
  return isDone;
};

it.each([
  ['far from the end', 900, 0, true],
  ['with less than a screen left', 1100, 1, true],
  ['with less than a screen left, from right to left', -1100, 1, true],
  ['at the end, where it has to wait', 2000, 1, false],
])('a row %s', async (_, scrollLeft, asked, isFree) => {
  const loadMore = vi.fn(() => new Promise(() => undefined));
  expect(await goesOn(scrollLeft, loadMore)).toBe(isFree);
  expect(loadMore).toHaveBeenCalledTimes(asked);
});

it('goes on once what came is drawn', async () => {
  const row = { scrollWidth: 3000, clientWidth: 1000, scrollLeft: 2000 };
  let frames = 0;
  vi.stubGlobal('requestAnimationFrame', (next: () => void) => {
    if (++frames === 3) row.scrollWidth = 9000;
    next();
  });
  await loadNearEnd(row as HTMLElement, async () => undefined);
  expect(frames).toBe(3);
});

it('goes on from the end when more has come, or there is no more', async () => {
  expect(await goesOn(2000, async () => undefined)).toBe(true);
  await loadNearEnd(rowAt(2000));
});
