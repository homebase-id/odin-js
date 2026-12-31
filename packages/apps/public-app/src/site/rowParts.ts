import type { Block, Space } from './siteFormat';

/** As wide as what is in them; the other blocks take the room there is */
export const isSized = (block: Block) => {
  if (block.kind === 'photo') return block.size !== 'full';
  if (block.kind === 'links' || block.kind === 'channels')
    return block.look === 'buttons' && !block.columns;
  return ['name', 'status', 'social', 'icon', 'button', 'follow', 'menu'].includes(block.kind);
};

const PHOTO_REM: Record<string, number> = { small: 3.5, medium: 8, large: 12 };
const fixedRem = (block: Block) =>
  block.kind === 'icon' ? 3 : block.kind === 'photo' ? (PHOTO_REM[block.size] ?? 0) : 0;
const SHARES = { narrow: 1 / 3, wide: 2 / 3 };

/**
 * How a block beside others gets its width: `fixed` can't change, `share` is that part of the row, `content` as wide
 * as what is in it but at most that part, and `rest` what the others leave. The parts never add up to more than the row.
 */
export type RowPart = { as: 'fixed' | 'rest' } | { as: 'share' | 'content'; part: number };

export const rowParts = (blocks: Block[]): RowPart[] => {
  const kinds = blocks.map((block) => {
    if (fixedRem(block)) return 'fixed';
    if (isSized(block) || block.share === 'fit') return 'content';
    return block.share ?? 'rest';
  });
  const count = (...wanted: string[]) => kinds.filter((kind) => wanted.includes(kind)).length;
  const asked = count('narrow') * SHARES.narrow + count('wide') * SHARES.wide;
  // What each block without a share is sure of
  const least = 1 / (blocks.length - count('fixed') + 1);
  const scale = Math.min(1, (1 - count('rest', 'content') * least) / asked);
  const left = 1 - (asked && asked * scale) - count('rest') * least;
  return kinds.map((kind) => {
    if (kind === 'fixed' || kind === 'rest') return { as: kind };
    if (kind === 'content') return { as: kind, part: left / count('content') };
    return { as: 'share', part: SHARES[kind as keyof typeof SHARES] * scale };
  });
};

// The gaps of siteLook's GAPS in rem, from md and from lg on
const GAP_REM: Record<Space, [number, number]> = {
  none: [0, 0],
  small: [0.75, 0.75],
  medium: [1.5, 1.5],
  large: [2.5, 3.5],
  huge: [4, 6],
};
// Rounded down, so parts that fill the row together don't go on in a next line
const rounded = (part: number) => (Math.floor(part * 10000 - 0.5) / 10000).toFixed(4);
/**
 * The width of a part as CSS, from md and from lg on: of the row without its gaps, photos and icons, but never too
 * narrow to read. When a row is too narrow for that, the last blocks go on in a next line.
 */
export const partWidths = (blocks: Block[], space: Space, part: number) =>
  GAP_REM[space].map((gap) => {
    const taken = gap * (blocks.length - 1) + blocks.reduce((sum, b) => sum + fixedRem(b), 0);
    return `max(min(7.5rem, 100%), (100% - ${taken}rem) * ${rounded(part)})`;
  });
