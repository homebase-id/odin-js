import { type ReactNode, useCallback, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { HOME_ROOT_PATH } from '@homebase-id/common-app';
import { useDocumentTitle } from '../../hooks/title/useDocumentTitle';
import { readSite, type Site } from '../../site/siteFormat';
import { SiteView } from '../../site/SiteView';

/** The owner's active site at its real addresses, and `children` at an address it has no page for */
const ActiveSite = ({ site: json, children }: { site: unknown; children: ReactNode }) => {
  const site = useMemo(() => readSite(json), [json]);
  const address =
    useLocation()
      .pathname.replace(/^\/|\/$/g, '')
      .toLowerCase() || site.home;
  return site.pages.some((page) => page.address === address) ? (
    <OwnPage site={site} address={address} />
  ) : (
    children
  );
};

const OwnPage = ({ site, address }: { site: Site; address: string }) => {
  const { home, pages } = site;
  const title = pages.find((page) => page.address === address)?.title;
  useDocumentTitle('', address === home || !title ? 'Homebase.id' : title);
  const hrefOf = useCallback(
    (to: string) => (to === home ? HOME_ROOT_PATH : `${HOME_ROOT_PATH}${to}`),
    [home]
  );
  return <SiteView site={site} address={address} hrefOf={hrefOf} />;
};

export default ActiveSite;
