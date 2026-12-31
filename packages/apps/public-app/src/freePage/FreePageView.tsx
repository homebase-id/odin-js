import { type SyntheticEvent, useEffect, useState } from 'react';
import { t } from '@homebase-id/common-app';
import type { FreePage } from '@homebase-id/js-lib/public';
import { makeTestDocument } from './testDocument';

// In a frame an address of this page (#prices) would open the page around it
const scrollInPage = ({ currentTarget }: SyntheticEvent<HTMLIFrameElement>) => {
  const page = currentTarget.contentDocument;
  page?.addEventListener('click', (event) => {
    const href = (event.target as Element).closest?.('a')?.getAttribute('href')?.trim();
    if (!href?.startsWith('#')) return;
    event.preventDefault();
    const id = decodeURIComponent(href.slice(1));
    const target = id ? page.getElementById(id) : page.documentElement;
    target?.scrollIntoView();
  });
};

/** A free page before it is published: it runs nothing and loads nothing, and only its links go anywhere */
export const FreePageView = ({ page }: { page: FreePage }) => {
  const [document, setDocument] = useState<string>();
  useEffect(() => {
    let isCurrent = true;
    makeTestDocument(page)
      .catch(() => `<p>${t('This page is too broken to show')}</p>`)
      .then((made) => isCurrent && setDocument(made));
    return () => {
      isCurrent = false;
    };
  }, [page]);

  if (!document) return null;
  return (
    <>
      {/* Only the page in the frame scrolls */}
      <style>{'html { overflow: hidden }'}</style>
      {/* White, as a browser shows a page that says no colour, also when the site is dark */}
      <iframe
        title={t('Preview')}
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        referrerPolicy="no-referrer"
        srcDoc={document}
        onLoad={scrollInPage}
        className="min-h-0 w-full grow border-0 bg-white"
      />
    </>
  );
};
