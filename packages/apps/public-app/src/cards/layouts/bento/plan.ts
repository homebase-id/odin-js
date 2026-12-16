import type { CardItem, CardLink } from '../../useCardData';

export type Entry = CardLink | CardItem | 'feed';
export type Tile = { entry: Entry | number; cols: number };
export type Band =
  | { kind: 'item'; item: CardItem }
  | { kind: 'row'; tiles: Tile[] }
  | {
      kind: 'hero';
      hero: CardLink;
      cols: number;
      beside: Tile[];
      besideCols: number;
      tall: boolean;
    };

const HALF = 2;

// Placed in order; a row a tile doesn't fit in is closed by spreading what is left of it over that
// row's tiles, last first, so no row has a hole
export const pack = (tiles: Tile[], cols: number) => {
  let start = 0;
  let used = 0;
  const close = (end: number) => {
    for (let left = cols - used, i = end - 1; left > 0; left--, i = i > start ? i - 1 : end - 1)
      tiles[i].cols += 1;
  };
  tiles.forEach((tile, i) => {
    if (used + tile.cols > cols) {
      close(i);
      start = i;
      used = 0;
    }
    used += tile.cols;
    if (used === cols) {
      start = i + 1;
      used = 0;
    }
  });
  if (used) close(tiles.length);
  return tiles;
};

const isItem = (entry: Entry): entry is CardItem => entry !== 'feed' && 'kind' in entry;

// The first link is the hero: two rows tall with up to `room` columns of half tiles beside it.
// `socials` are the social tiles' widths, after everything else.
export const plan = ({
  entries,
  hero,
  socials,
  cols,
  room,
}: {
  entries: Entry[];
  hero: CardLink | undefined;
  socials: number[];
  cols: number;
  room: number;
}) => {
  const bands: Band[] = [];
  let run: Tile[] = [];
  const close = () => {
    if (run.length) bands.push({ kind: 'row', tiles: pack(run, cols) });
    run = [];
  };
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (isItem(entry)) {
      close();
      bands.push({ kind: 'item', item: entry });
    } else if (entry === hero) {
      close();
      const perRow = room / HALF;
      const beside: Tile[] = [];
      while (beside.length < 2 * perRow && i + 1 < entries.length && !isItem(entries[i + 1]))
        beside.push({ entry: entries[++i], cols: HALF });
      const tall = beside.length <= perRow;
      const rows = tall ? [beside] : [beside.slice(0, perRow), beside.slice(perRow)];
      rows.forEach((row) => pack(row, room));
      bands.push({
        kind: 'hero',
        hero,
        cols: beside.length ? HALF : HALF + room,
        beside,
        besideCols: room,
        tall,
      });
    } else run.push({ entry, cols: HALF });
  }
  socials.forEach((width, i) => run.push({ entry: i, cols: width }));
  close();
  return bands;
};
