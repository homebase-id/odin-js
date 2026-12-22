import { useEffect } from 'react';
import { useNavigationType } from 'react-router-dom';
import { useSiteData } from '@homebase-id/common-app';

/**
 * Sets the page's title: `title`, or "<owner's name> | <section>" when that is empty. Pass undefined
 * while it is loading. Not a <title> element: React adds its own next to the one the server wrote.
 */
export const useDocumentTitle = (title: string | undefined, section: string) => {
  const ownerName = useSiteData().data?.owner?.displayName;
  // On the first load the server's title is already right, so it stays until there is a better one
  const keepCurrent = useNavigationType() === 'POP' && title === undefined;
  const pageTitle = keepCurrent ? undefined : title || (ownerName && `${ownerName} | ${section}`);

  useEffect(() => {
    if (pageTitle) document.title = pageTitle;
  }, [pageTitle]);
};
