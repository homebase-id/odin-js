import { describe, expect, it } from 'vitest';
import { partWidths, rowParts } from './rowParts';
import { type Block, NAMES } from './siteFormat';

const box = (share?: 'narrow' | 'wide' | 'fit') => ({ kind: 'box', blocks: [], share }) as Block;
const BLOCKS: Record<string, Block> = {
  text: { kind: 'text', markdown: 'x', size: 'medium' },
  narrow: box('narrow'),
  wide: box('wide'),
  fit: box('fit'),
  links: { kind: 'links', look: 'buttons' },
  status: { kind: 'status' },
  photo: { kind: 'photo', size: 'large', shape: 'circle' },
};
const names = Object.keys(BLOCKS);
const rows = names.flatMap((a) =>
  names.flatMap((b) => [
    [a, b],
    ...names.flatMap((c) => [[a, b, c], ...names.map((d) => [a, b, c, d])]),
  ])
);
const partsOf = (row: string[]) => rowParts(row.map((name) => BLOCKS[name]));
const partIn = (row: string[]) =>
  partsOf(row).map((part) => ('part' in part ? part.part : part.as));

describe('rowParts', () => {
  it('never gives out more than the row, and leaves every other block some', () => {
    expect(rows).toHaveLength(7 ** 2 + 7 ** 3 + 7 ** 4);
    for (const row of rows) {
      const parts = partsOf(row);
      const given = parts.reduce((sum, part) => sum + ('part' in part ? part.part : 0), 0);
      const rest = parts.filter((part) => part.as === 'rest').length;
      const inPlay = parts.filter((part) => part.as !== 'fixed').length;
      expect(given, row.join(' ')).toBeLessThanOrEqual(1 + 1e-9);
      // The least a block without a share gets; none is a sliver
      if (rest) expect((1 - given) / rest, row.join(' ')).toBeGreaterThan(0.199);
      parts.forEach(
        (part) =>
          'part' in part && expect(part.part * (inPlay + 1), row.join(' ')).toBeGreaterThan(0.66)
      );
    }
  });

  it('gives a share what it asks for when that is there', () => {
    expect(partIn(['narrow', 'wide'])).toEqual([1 / 3, 2 / 3]);
    expect(partIn(['narrow', 'text'])).toEqual([1 / 3, 'rest']);
    expect(partIn(['narrow', 'narrow', 'narrow'])).toEqual([1 / 3, 1 / 3, 1 / 3]);
    expect(partIn(['narrow', 'narrow'])).toEqual([1 / 3, 1 / 3]);
    expect(partIn(['wide', 'wide'])).toEqual([0.5, 0.5]);
    expect(partIn(['photo', 'text'])).toEqual(['fixed', 'rest']);
  });

  it('counts the gaps, photos and icons', () => {
    const widths = (names: string[], space: (typeof NAMES)['space'][number]) =>
      partWidths(
        names.map((name) => BLOCKS[name]),
        space,
        0.5
      );
    expect(widths(['narrow', 'wide', 'text'], 'large')).toEqual([
      'max(min(7.5rem, 100%), (100% - 5rem) * 0.4999)',
      'max(min(7.5rem, 100%), (100% - 7rem) * 0.4999)',
    ]);
    expect(widths(['photo', 'text'], 'none')[0]).toBe(
      'max(min(7.5rem, 100%), (100% - 12rem) * 0.4999)'
    );
  });
});
