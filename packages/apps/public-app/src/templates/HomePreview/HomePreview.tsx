import { Helmet } from 'react-helmet-async';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { NotFound, t, useDotYouClientContext, useSiteData } from '@homebase-id/common-app';
import { Arrow } from '@homebase-id/common-app/icons';
import type { HomebaseFile } from '@homebase-id/js-lib/core';
import {
  getOwnSite,
  getOwnSites,
  getPublicPage,
  publicPageOf,
  type SiteInfo,
} from '@homebase-id/js-lib/public';
import { FreePageView } from '../../freePage/FreePageView';
import { useDocumentTitle } from '../../hooks/title/useDocumentTitle';
import { readActiveSite, readSite } from '../../site/siteFormat';
import { SiteView } from '../../site/SiteView';
import { themeToSite } from '../../site/themeToSite';

type Template = { id: string; name: string; site: unknown };
const useTemplates = () =>
  useQuery({
    queryKey: ['homepage-templates'],
    queryFn: async (): Promise<Template[]> =>
      (await fetch('/homepage-templates/templates.json')).json(),
    staleTime: Infinity,
  });

// Only the owner's browser asks: for anyone else there is nothing to find, not even an error
const useOwnSites = () => {
  const client = useDotYouClientContext();
  return useQuery({
    queryKey: ['own-sites'],
    queryFn: () => getOwnSites(client),
    enabled: client.isOwner(),
  });
};
// A free page comes with all its pictures: not again whenever the window is looked at, and not kept for long
const MINUTE = 60 * 1000;
const useOwnSite = (fileId: string | undefined) => {
  const client = useDotYouClientContext();
  return useQuery({
    queryKey: ['own-site', fileId],
    queryFn: () => getOwnSite(client, fileId as string),
    enabled: !!fileId,
    refetchOnWindowFocus: false,
    gcTime: MINUTE,
  });
};

const TODAY = 'today';
const usePublicPage = (fileId: string | undefined) => {
  const client = useDotYouClientContext();
  return useQuery({
    queryKey: ['public-page', fileId],
    queryFn: () => getPublicPage(client, fileId as string),
    enabled: !!fileId,
    // A public copy never changes: another one gets another id
    staleTime: Infinity,
    gcTime: MINUTE,
  });
};

// Either `site`, a template, or `own`, a file of the owner's
type Shown = { site: string } | { own: string };
const hrefOf = (shown: Shown, page?: string) =>
  `/home-preview?${new URLSearchParams({ ...shown, ...(page && { page }) })}`;

/** The owner's public profile in the templates and, for the owner, in their own sites. Nothing is saved. */
const HomePreview = () => {
  const [params] = useSearchParams();
  const isOwner = useDotYouClientContext().isOwner();
  const own = (isOwner && params.get('own')) || undefined;
  const settings = useSiteData().data?.home?.templateSettings;
  const { data: templates, isFetched } = useTemplates();
  const { data: ownSites } = useOwnSites();
  const { data: ownSite, isFetched: isOwnFetched } = useOwnSite(own);
  useDocumentTitle('', t('Preview'));

  const wanted = params.get('site') ?? TODAY;
  const template = templates?.find(({ id }) => id === wanted);
  const publicId = own || template ? undefined : publicPageOf(settings?.site);
  const { data: publicPage, isFetched: isPublicFetched } = usePublicPage(publicId);

  const ownContent = ownSite?.fileMetadata.appData.content;
  const ownPage = ownContent?.kind ? ownContent : undefined;
  const page = own ? ownPage : publicPage;
  const site = useMemo(() => {
    if (own) return ownContent && !ownContent.kind ? readSite(ownContent.site) : undefined;
    if (template) return readSite(template.site);
    return readActiveSite(settings?.site) ?? readSite(themeToSite(settings, t));
  }, [own, ownContent, template, settings]);

  if (!settings || !(own ? isOwnFetched : isFetched || wanted === TODAY)) return null;
  if (publicId && !isPublicFetched) return null;
  const shown: Shown = own ? { own } : { site: template?.id ?? TODAY };
  return (
    <div
      className={
        // A free page has no bar of the site over it
        page ? 'bg-page-background fixed inset-0 z-50 flex flex-col' : 'flex grow flex-col'
      }
    >
      <Helmet>
        <meta name="robots" content="noindex" />
      </Helmet>
      {page ? (
        <main className="flex min-h-0 grow flex-col">
          <FreePageView page={page} />
        </main>
      ) : site ? (
        <SiteView
          key={hrefOf(shown)}
          site={site}
          address={params.get('page') ?? undefined}
          hrefOf={(address) => hrefOf(shown, address)}
        />
      ) : (
        <main className="flex grow flex-col">
          <NotFound />
        </main>
      )}
      <PreviewBar templates={templates ?? []} ownSites={ownSites ?? []} current={hrefOf(shown)} />
    </div>
  );
};

type Choice = { name: string; href: string };
const PreviewBar = ({
  templates,
  ownSites,
  current,
}: {
  templates: Template[];
  ownSites: HomebaseFile<SiteInfo>[];
  current: string;
}) => {
  const navigate = useNavigate();
  const isOwner = useDotYouClientContext().isOwner();
  const examples: Choice[] = [
    { name: t('Your page today'), href: hrefOf({ site: TODAY }) },
    ...templates.map(({ id, name }) => ({ name: t(name), href: hrefOf({ site: id }) })),
  ];
  const own: Choice[] = ownSites.map(({ fileId, fileMetadata }) => ({
    name: fileMetadata.appData.content.name,
    href: hrefOf({ own: fileId }),
  }));
  const choices = [...examples, ...own];
  const index = choices.findIndex(({ href }) => href === current);
  const go = (to: number) => navigate(choices[(to + choices.length) % choices.length].href);
  const options = (some: Choice[]) =>
    some.map(({ name, href }) => (
      <option key={href} value={href}>
        {name}
      </option>
    ));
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
          onClick={() => go(Math.max(index, 0) - 1)}
        >
          <Arrow aria-hidden className="h-4 w-4 rotate-180 rtl:rotate-0" />
        </button>
        <select
          aria-label={t('Page to preview')}
          value={index < 0 ? '' : current}
          onChange={(e) => navigate(e.target.value)}
          className="focus-visible:outline-primary h-11 cursor-pointer appearance-none rounded bg-transparent text-center text-sm font-medium focus-visible:outline focus-visible:outline-2"
        >
          {index < 0 ? <option value="" /> : null}
          {own.length ? (
            <>
              <optgroup label={t('Templates')}>{options(examples)}</optgroup>
              <optgroup label={t('Your sites')}>{options(own)}</optgroup>
            </>
          ) : (
            options(examples)
          )}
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
