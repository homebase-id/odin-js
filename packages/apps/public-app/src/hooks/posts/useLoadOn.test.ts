import { beforeEach, expect, it, vi } from 'vitest';
import { useLoadOn } from './useLoadOn';

// As one component that is drawn again and again
let ref: { current: unknown };
let ranWith: unknown[] | undefined;
vi.mock('react', () => ({
  useRef: () => ref,
  useEffect: (run: () => void, needs: unknown[]) => {
    if (ranWith && needs.every((need, index) => need === ranWith?.[index])) return;
    ranWith = needs;
    run();
  },
}));
const loadMore = vi.fn(async () => undefined);
const draw = (isShort: boolean, data: unknown, isFetching = false) => {
  loadMore.mockClear();
  useLoadOn(isShort, data, isFetching, loadMore);
  return loadMore.mock.calls.length;
};

beforeEach(() => {
  ref = { current: undefined };
  ranWith = undefined;
});

it('asks once for each answer, for as long as there is too little', () => {
  expect(draw(true, 'ten')).toBe(1);
  expect(draw(true, 'ten')).toBe(0);
  expect(draw(true, 'ten', true)).toBe(0);
  expect(draw(true, 'forty')).toBe(1);
  expect(draw(false, 'seventy')).toBe(0);
});

it('waits for what is fetched already', () => {
  expect(draw(true, 'ten', true)).toBe(0);
  expect(draw(true, 'ten')).toBe(1);
});

it('asks again after a failure only once there was enough', () => {
  expect(draw(true, 'ten')).toBe(1);
  draw(true, 'ten', true);
  expect(draw(true, 'ten')).toBe(0);
  expect(draw(false, 'ten')).toBe(0);
  expect(draw(true, 'ten')).toBe(1);
});
