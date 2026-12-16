import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { t } from '@homebase-id/common-app';
import { CARD_TEXT_PLATE, type CardDesign } from '../CardDesign';
import { isCardItem, type CardData, type CardItem } from '../useCardData';
import { drawnBlocks, isDrawnEntry } from './Blocks';
import { POSTS_HREF } from './posts';

export type NumberedLine = { id: string; text: string; href: string; internal: boolean };
// An item carries the count so far, so the last entry's n is the number of lines
export type NumberedEntry = { entry: CardItem | NumberedLine; n: number };

// The links as numbered lines, the feed among them where its block sits
// eslint-disable-next-line react-refresh/only-export-components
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

export const NumberedLink = ({
  line,
  n,
  className,
  numberClassName,
  children,
}: {
  line: NumberedLine;
  n: number;
  className: string;
  numberClassName: string;
  children?: ReactNode;
}) => {
  const inner = (
    <>
      <span aria-hidden className={numberClassName}>
        <span className={CARD_TEXT_PLATE}>{String(n).padStart(2, '0')}</span>
      </span>
      <span dir="auto" className="min-w-0 [overflow-wrap:anywhere]">
        <span className={CARD_TEXT_PLATE}>{line.text}</span>
      </span>
      {children}
    </>
  );
  return line.internal ? (
    <Link to={line.href} className={className}>
      {inner}
    </Link>
  ) : (
    <a href={line.href} target="_blank" rel="noopener noreferrer" className={className}>
      {inner}
    </a>
  );
};
