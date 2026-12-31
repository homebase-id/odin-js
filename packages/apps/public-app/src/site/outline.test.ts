import { describe, expect, it } from 'vitest';
import { headingRanks } from './outline';
import { readSite } from './siteFormat';

const ranksOf = (...blocks: unknown[]) => {
  const site = readSite({ pages: [{ address: 'home', blocks }] });
  return [...headingRanks(site.pages[0].blocks).values()];
};
const heading = (level: string) => ({ kind: 'heading', level, text: level });

describe('headingRanks', () => {
  it('has one h1, and never skips a rank', () => {
    expect(ranksOf(heading('title'), heading('small'), heading('section'))).toEqual([1, 2, 2]);
    expect(ranksOf(heading('title'), heading('section'), heading('small'))).toEqual([1, 2, 3]);
    expect(ranksOf(heading('title'), heading('title'))).toEqual([1, 2]);
  });
  it('reads containers in order, and a small name is no heading', () => {
    expect(
      ranksOf(
        { kind: 'name', level: 'small' },
        { kind: 'box', blocks: [heading('title'), { kind: 'grid', blocks: [heading('small')] }] }
      )
    ).toEqual([1, 2]);
  });
  it('puts the items of a list below its title', () => {
    expect(ranksOf(heading('title'), { kind: 'posts', title: 'News' })).toEqual([1, 3]);
    expect(ranksOf(heading('title'), { kind: 'posts' })).toEqual([1, 2]);
  });
});
