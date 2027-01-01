import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BuiltInAttributes,
  BuiltInProfiles,
  Attribute,
  LinkFields,
  getProfileAttributes,
} from '@homebase-id/js-lib/profile';
import { GetFile, type ResponseEntry } from '@homebase-id/js-lib/public';
import { getProfileAttributesOverPeer } from '@homebase-id/js-lib/peer';
import { useDotYouClientContext } from '../../auth/useDotYouClientContext';

interface LinkData {
  text: string;
  target: string;
  style?: string;
  icon?: string;
  thumb?: { fileId?: string; key?: string };
  id: string;
  priority: number;
}

/** Last one first, as the file is read; what shows them puts them in order */
export const publishedLinks = (siteData: Map<string, ResponseEntry[]>): LinkData[] | undefined =>
  siteData
    .get('link')
    ?.flatMap(({ payload }) => {
      const { id, priority, data } = (payload ?? {}) as Attribute;
      return data
        ? [
            {
              text: data[LinkFields.LinkText] as string,
              target: data[LinkFields.LinkTarget] as string,
              style: data[LinkFields.LinkStyle],
              icon: data[LinkFields.LinkIcon],
              thumb: data[LinkFields.LinkThumb],
              id,
              priority,
            },
          ]
        : [];
    })
    .sort((attrA, attrB) => attrB.priority - attrA.priority);

export const linksQueryKey = (odinId?: string) => ['links', odinId || ''];

export const useLinks = (props?: { odinId: string } | undefined) => {
  const { odinId } = props || {};

  const dotYouClient = useDotYouClientContext();
  const isAuthenticated = !!dotYouClient.getHostIdentity();
  const queryClient = useQueryClient();

  const fetchData: (odinId?: string) => Promise<LinkData[] | undefined> = async () => {
    const fetchStaticData = async () => {
      if (odinId) return null;

      const fileData = await GetFile(dotYouClient, 'sitedata.json');
      return publishedLinks(fileData);
    };

    const fetchDynamicData = async () => {
      try {
        const linkAttributes = odinId
          ? await getProfileAttributesOverPeer(dotYouClient, odinId, BuiltInAttributes.Link)
          : await getProfileAttributes(dotYouClient, BuiltInProfiles.StandardProfileId, undefined, [
              BuiltInAttributes.Link,
            ]);

        return linkAttributes
          ?.map((dsr) => {
            const attr = dsr.fileMetadata.appData.content;

            return {
              text: attr.data?.[LinkFields.LinkText] as string,
              target: attr.data?.[LinkFields.LinkTarget] as string,
              style: attr.data?.[LinkFields.LinkStyle],
              icon: attr.data?.[LinkFields.LinkIcon],
              thumb: attr.data?.[LinkFields.LinkThumb],
              id: attr.id,
              priority: attr.priority,
            };
          })
          .sort((attrA, attrB) => attrA.priority - attrB.priority);
      } catch (e) {
        console.error('failed to fetch dynamic data', e);
      }
    };

    const returnData = (await fetchStaticData()) ?? (await fetchDynamicData());

    if (isAuthenticated) {
      // We are authenticated, so we might have more data when fetching non-static data; Let's do so async with timeout to allow other static info to load and render
      setTimeout(async () => {
        const dynamicData = await fetchDynamicData();
        if (dynamicData) queryClient.setQueryData(linksQueryKey(odinId), dynamicData);
      }, 500);
    }

    return returnData;
  };

  return useQuery({
    queryKey: linksQueryKey(odinId),
    queryFn: () => fetchData(odinId),
    staleTime: 1000 * 60 * 60 * 24, // 24 hours
  });
};
