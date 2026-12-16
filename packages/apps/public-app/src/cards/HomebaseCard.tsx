import type { FC } from 'react';
import './fonts.css';
import { CardBackground } from './parts/Background';
import { cardVars, type LayoutId, type LayoutProps } from './CardDesign';
import { PosterCard } from './layouts/poster/PosterCard';
import { BoardCard } from './layouts/board/BoardCard';
import { CollageCard } from './layouts/collage/CollageCard';
import { DossierCard } from './layouts/dossier/DossierCard';
import { LinksCard } from './layouts/links/LinksCard';
import { BentoCard } from './layouts/bento/BentoCard';
import { CoverCard } from './layouts/cover/CoverCard';
import { PassCard } from './layouts/pass/PassCard';
import { TabsCard } from './layouts/tabs/TabsCard';
import { SpineCard } from './layouts/spine/SpineCard';
import { MonoCard } from './layouts/mono/MonoCard';

const CARDS: Record<LayoutId, FC<LayoutProps>> = {
  poster: PosterCard,
  board: BoardCard,
  collage: CollageCard,
  dossier: DossierCard,
  links: LinksCard,
  bento: BentoCard,
  cover: CoverCard,
  pass: PassCard,
  tabs: TabsCard,
  spine: SpineCard,
  mono: MonoCard,
};

export const HomebaseCard = ({ design, data, className }: LayoutProps & { className?: string }) => {
  const Layout = CARDS[design.layout];
  return (
    <article
      style={cardVars(design)}
      className={`relative isolate overflow-hidden ${className ?? ''}`}
    >
      <CardBackground design={design} data={data} />
      <Layout design={design} data={data} />
    </article>
  );
};
