import { createContext, useContext } from 'react';
import type { Rank } from './outline';
import type { Block, Site } from './siteFormat';
import type { Lines } from './siteLook';

type SiteContextValue = {
  site: Site;
  address: string;
  /** Where a page of the site is; the site itself doesn't know its address */
  hrefOf: (address: string) => string;
  ranks: Map<Block, Rank>;
};

export const SiteContext = createContext<SiteContextValue | undefined>(undefined);

export const useSite = () => {
  const value = useContext(SiteContext);
  if (!value) throw new Error('A block is drawn inside a SiteView');
  return value;
};

export const useRank = (block: Block): Rank => useSite().ranks.get(block) ?? 2;

export const AT_START: Lines = { phone: 'start', at: '', wide: 'start' };
/** How the blocks round this one line up */
export const LinesContext = createContext(AT_START);
