import type { FC } from 'react';
import './fonts.css';
import { CardBackground } from './parts/Background';
import { cardVars, type LayoutId, type LayoutProps } from './CardDesign';
import { PosterPage } from './layouts/poster/PosterPage';
import { BoardPage } from './layouts/board/BoardPage';
import { CollagePage } from './layouts/collage/CollagePage';
import { DossierPage } from './layouts/dossier/DossierPage';
import { LinksPage } from './layouts/links/LinksPage';
import { BentoPage } from './layouts/bento/BentoPage';
import { CoverPage } from './layouts/cover/CoverPage';
import { PassPage } from './layouts/pass/PassPage';
import { TabsPage } from './layouts/tabs/TabsPage';
import { SpinePage } from './layouts/spine/SpinePage';
import { MonoPage } from './layouts/mono/MonoPage';

const PAGES: Record<LayoutId, FC<LayoutProps>> = {
  poster: PosterPage,
  board: BoardPage,
  collage: CollagePage,
  dossier: DossierPage,
  links: LinksPage,
  bento: BentoPage,
  cover: CoverPage,
  pass: PassPage,
  tabs: TabsPage,
  spine: SpinePage,
  mono: MonoPage,
};

export const CardPage = ({ design, data }: LayoutProps) => {
  const Layout = PAGES[design.layout];
  return (
    <div style={cardVars(design)} className="relative isolate min-h-screen overflow-hidden">
      <CardBackground design={design} data={data} />
      <Layout design={design} data={data} />
    </div>
  );
};
