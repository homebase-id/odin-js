import { Helmet } from 'react-helmet-async';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMemo } from 'react';
import { t, useDotYouClientContext, useSiteData } from '@homebase-id/common-app';
import { Arrow } from '@homebase-id/common-app/icons';
import { HomePageTheme } from '@homebase-id/js-lib/public';
import { useDocumentTitle } from '../../hooks/title/useDocumentTitle';
import { readSite } from '../../site/siteFormat';
import { SiteView } from '../../site/SiteView';
import { themeToSite } from '../../site/themeToSite';
import photographer from '../../site/examples/photographer.json?raw';
import business from '../../site/examples/business.json?raw';
import invitation from '../../site/examples/invitation.json?raw';

type Settings = Record<string, unknown> | undefined;
const layout = (themeId: HomePageTheme) => (settings: Settings) =>
  themeToSite({ ...settings, themeId }, t);

const SITES: { key: string; name: string; json: (settings: Settings) => unknown }[] = [
  { key: 'today', name: 'Your page today', json: (settings) => themeToSite(settings, t) },
  { key: 'vertical', name: 'Vertical posts', json: layout(HomePageTheme.VerticalPosts) },
  { key: 'horizontal', name: 'Horizontal posts', json: layout(HomePageTheme.HorizontalPosts) },
  { key: 'cover', name: 'Cover page', json: layout(HomePageTheme.CoverPage) },
  { key: 'links', name: 'Link page', json: layout(HomePageTheme.Links) },
  { key: 'photographer', name: 'Photographer', json: () => JSON.parse(photographer) },
  { key: 'business', name: 'Small business', json: () => JSON.parse(business) },
  { key: 'invitation', name: 'Invitation', json: () => JSON.parse(invitation) },
];
const hrefOf = (site: string, page?: string) =>
  `/home-preview?${new URLSearchParams({ site, ...(page && { page }) })}`;

/** The owner's public profile in the new format: today's layouts and some they can't make. Nothing is saved. */
const HomePreview = () => {
  const [params] = useSearchParams();
  const settings = useSiteData().data?.home?.templateSettings as Settings;
  const index = Math.max(
    SITES.findIndex((site) => site.key === params.get('site')),
    0
  );
  const { key, json } = SITES[index];
  const site = useMemo(() => readSite(json(settings)), [json, settings]);
  useDocumentTitle('', t('Preview'));

  if (!settings) return null;
  return (
    <div className="flex grow flex-col">
      <Helmet>
        <meta name="robots" content="noindex" />
      </Helmet>
      <SiteView
        key={key}
        site={site}
        address={params.get('page') ?? undefined}
        hrefOf={(address) => hrefOf(key, address)}
      />
      <PreviewBar index={index} />
    </div>
  );
};

const PreviewBar = ({ index }: { index: number }) => {
  const navigate = useNavigate();
  const isOwner = useDotYouClientContext().isOwner();
  const go = (to: number) => navigate(hrefOf(SITES[(to + SITES.length) % SITES.length].key));
  const arrow =
    'flex h-11 w-11 items-center justify-center rounded-full hover:bg-foreground/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary';
  return (
    <div
      className={`pointer-events-none sticky z-20 flex h-0 items-end justify-center ${
        isOwner ? 'bottom-[4.5rem] md:bottom-3' : 'bottom-3'
      }`}
    >
      <div
        role="group"
        aria-label={t('Preview')}
        className="border-outline-variant bg-background/90 text-foreground pointer-events-auto mb-3 flex items-center rounded-full border shadow-lg backdrop-blur-md"
      >
        <button
          type="button"
          className={arrow}
          aria-label={t('Previous')}
          onClick={() => go(index - 1)}
        >
          <Arrow aria-hidden className="h-4 w-4 rotate-180 rtl:rotate-0" />
        </button>
        <select
          aria-label={t('Page to preview')}
          value={index}
          onChange={(e) => go(Number(e.target.value))}
          className="focus-visible:outline-primary h-11 cursor-pointer appearance-none rounded bg-transparent text-center text-sm font-medium focus-visible:outline focus-visible:outline-2"
        >
          {SITES.map(({ key, name }, i) => (
            <option key={key} value={i}>
              {t(name)}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={arrow}
          aria-label={t('Next')}
          onClick={() => go(index + 1)}
        >
          <Arrow aria-hidden className="h-4 w-4 rtl:rotate-180" />
        </button>
      </div>
    </div>
  );
};

export default HomePreview;
