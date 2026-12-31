import { type ReactNode, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { HOME_ROOT_PATH } from '@homebase-id/common-app';
import { useDocumentTitle } from '../../hooks/title/useDocumentTitle';
import { readActiveSite, type Site } from '../../site/siteFormat';
import { SiteView } from '../../site/SiteView';

/** The owner's active site at its real addresses, and `children` at an address it has no page for */
const ActiveSite = ({ site: json, children }: { site: unknown; children: ReactNode }) => {
  const site = useMemo(() => readActiveSite(json), [json]);
  const address =
    useLocation()
      .pathname.replace(/^\/|\/$/g, '')
      .toLowerCase() || site?.home;
  const page = site?.pages.find((page) => page.address === address);
  return site && page ? <OwnPage site={site} page={page} /> : children;
};

const OwnPage = ({ site, page }: { site: Site; page: Site['pages'][number] }) => {
  useDocumentTitle('', page.address === site.home ? 'Homebase.id' : page.title);
  return (
    <SiteView
      site={site}
      address={page.address}
      hrefOf={(address) => `${HOME_ROOT_PATH}${address === site.home ? '' : address}`}
    />
  );
};

export default ActiveSite;
