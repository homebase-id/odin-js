import { type ReactNode, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  type PageData,
  seedPageData,
  takePageData,
  useDotYouClientContext,
} from '@homebase-id/common-app';

let taken: { data: PageData | undefined; path: string } | undefined;
let seeding: Promise<void> | undefined;

/** Draws the app once it has what the server sent with the page */
export const WithPageData = ({ children }: { children: ReactNode }) => {
  const queryClient = useQueryClient();
  const dotYouClient = useDotYouClientContext();
  taken ??= { data: takePageData(), path: window.location.pathname };
  const { data, path } = taken;
  const [isReady, setIsReady] = useState(!data);

  useEffect(() => {
    if (!data) return;
    seeding ??= seedPageData(queryClient, dotYouClient, data, path).catch((e) =>
      console.error('[pageData] the page asks for the rest', e)
    );
    seeding.then(() => setIsReady(true));
  }, [queryClient, dotYouClient, data, path]);

  return isReady ? children : null;
};
