import { t } from '@homebase-id/common-app';
import type { CardDesign } from '../CardDesign';
import { isCardItem, type CardData, type CardItem } from '../useCardData';
import { drawnBlocks, isDrawnEntry } from './Blocks';
import { POSTS_HREF } from './posts';

export type NumberedLine = { id: string; text: string; href: string; internal: boolean };
// An item carries the count so far, so the last entry's n is the number of lines
export type NumberedEntry = { entry: CardItem | NumberedLine; n: number };

// The links as numbered lines, the feed among them where its block sits
export const numberedEntries = (design: CardDesign, data: CardData): NumberedEntry[] => {
  let n = 0;
  return drawnBlocks(design, data)
    .flatMap((block): (CardItem | NumberedLine)[] =>
      block.kind === 'moments'
        ? [{ id: 'feed', text: t('Feed'), href: POSTS_HREF, internal: true }]
        : data.links
            .filter(isDrawnEntry)
            .map((entry) =>
              isCardItem(entry)
                ? entry
                : { id: entry.id, text: entry.text, href: entry.target, internal: false }
            )
    )
    .map((entry) => ({ entry, n: 'kind' in entry ? n : ++n }));
};
