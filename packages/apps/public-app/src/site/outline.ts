import type { Block } from './siteFormat';

export type Rank = 1 | 2 | 3;

/**
 * The heading rank of each block that has one, in reading order: the first title is the page's h1, sections are h2, and
 * a small heading is one below what it follows, so no rank is skipped. A list gets the rank of its items.
 */
export const headingRanks = (blocks: Block[]): Map<Block, Rank> => {
  const ranks = new Map<Block, Rank>();
  let hasTitle = false;
  let above: 1 | 2 = 1;
  const walk = (block: Block) => {
    // A small name is a label, not a heading
    if (block.kind === 'heading' || (block.kind === 'name' && block.level !== 'small')) {
      if (block.level === 'title' && !hasTitle) {
        hasTitle = true;
        above = 1;
        ranks.set(block, 1);
      } else if (block.level === 'small') {
        ranks.set(block, (above + 1) as Rank);
      } else {
        above = 2;
        ranks.set(block, 2);
      }
    } else if ('look' in block && block.kind !== 'menu') {
      if (block.title) above = 2;
      ranks.set(block, (above + 1) as Rank);
    } else if (block.kind === 'text') {
      ranks.set(block, (above + 1) as Rank);
    }
    if ('blocks' in block) block.blocks.forEach(walk);
  };
  blocks.forEach(walk);
  return ranks;
};
