import { useMemo } from 'react';
import '../cards/fonts.css';
import './site.css';
import { BlockView, Container } from './Blocks';
import { isContainer, type Block, type Site } from './siteFormat';
import { headingRanks } from './outline';
import { SiteContext } from './SiteContext';
import { BANDS, siteVars } from './siteLook';

type Part = { band: Extract<Block, { kind: 'box' | 'row' | 'grid' }> } | { flow: Block[] };

// Containers are parts of the page of their own; the other blocks between two of them share one
const parts = (blocks: Block[]) =>
  blocks.reduce<Part[]>((all, block) => {
    const last = all[all.length - 1];
    if (isContainer(block)) all.push({ band: block });
    else if (last && 'flow' in last) last.flow.push(block);
    else all.push({ flow: [block] });
    return all;
  }, []);

const PAGE = 'mx-auto w-full max-w-[calc(var(--site-page)-2.5rem)]';

const Parts = ({ blocks, inTop }: { blocks: Block[]; inTop?: boolean }) => {
  const all = parts(blocks);
  return all.map((part, index) => {
    const before = all[index - 1];
    // Two parts on the bare page don't need their room twice
    const joins = before && !('band' in before && before.band.width === 'full');
    if ('band' in part) {
      const { band } = part;
      if (band.width === 'full') return <Container key={index} block={band} place="edge" />;
      const hangs = band.blocks.some((b) => 'overlap' in b && b.overlap) || !!band.overlap;
      return (
        <div
          key={index}
          className={`px-5 ${band.height === 'screen' ? 'flex grow flex-col' : ''} ${
            BANDS[band.space ?? (inTop ? 'small' : 'medium')]
          } ${hangs ? 'pt-4! lg:pt-4!' : joins ? 'pt-0! lg:pt-0!' : ''}`}
        >
          <Container block={band} place="page" />
        </div>
      );
    }
    return (
      <div
        key={index}
        className={`px-5 ${inTop ? 'py-2' : BANDS.medium} ${joins && !inTop ? 'pt-0! lg:pt-0!' : ''}`}
      >
        <div className={`${PAGE} flex flex-col gap-10`}>
          {part.flow.map((block, i) => (
            <BlockView key={i} block={block} className="w-full" />
          ))}
        </div>
      </div>
    );
  });
};

/** A page of a site, drawn from its JSON. Nothing in it can reach outside this element, so not over the site's bars. */
export const SiteView = ({
  site,
  address,
  hrefOf,
}: {
  site: Site;
  address?: string;
  hrefOf: (address: string) => string;
}) => {
  const page =
    site.pages.find((p) => p.address === address) ??
    site.pages.find((p) => p.address === site.home) ??
    site.pages[0];
  const ranks = useMemo(() => headingRanks([...site.top, ...page.blocks]), [site, page]);

  return (
    <SiteContext.Provider value={{ site, address: page.address, hrefOf, ranks }}>
      <div
        style={siteVars(site.style)}
        className="bg-page-background text-foreground relative isolate flex grow flex-col overflow-clip [--site-page:100vw] sm:[--site-page:640px] md:[--site-page:768px] lg:[--site-page:1024px] xl:[--site-page:1280px] 2xl:[--site-page:1536px]"
      >
        <Parts blocks={site.top} inTop />
        <main key={page.address} className="flex grow flex-col">
          <Parts blocks={page.blocks} />
        </main>
      </div>
    </SiteContext.Provider>
  );
};
