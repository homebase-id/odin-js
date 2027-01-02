import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BuiltInAttributes,
  BuiltInProfiles,
  MinimalProfileFields,
  Attribute,
  getProfileAttributes,
} from '@homebase-id/js-lib/profile';
import { GetFile, type ResponseEntry } from '@homebase-id/js-lib/public';
import type { EmbeddedThumb } from '@homebase-id/js-lib/core';
import { getProfileAttributesOverPeer } from '@homebase-id/js-lib/peer';
import { useDotYouClientContext } from '../../auth/useDotYouClientContext';

type BioData = {
  id: string;
  body: string;
  priority: number;
};

type ExperienceData = {
  title: string;
  link?: string;
  imageFileId?: string;
  imageFileKey?: string;
  imagePreviewThumbnail?: EmbeddedThumb;
  lastModified: number | undefined;
  body: string | Record<string, unknown>[];
  id: string;
  priority: number;
};

export type BiographyData = {
  bioData?: BioData;
  bioSummary?: BioData;
  experience: ExperienceData[];
};

/** Undefined when the file has none of it, or not all */
export const publishedBiography = (
  siteData: Map<string, ResponseEntry[]>
): BiographyData | undefined => {
  const sections = ['short-bio', 'short-bio-summary', 'long-bio'].map((name) => siteData.get(name));
  const entries = sections.flatMap((section) => section ?? []);
  if (!sections.some(Boolean) || entries.some(({ payload }) => !payload)) return;

  const [bio, summary, experience] = sections.map(
    (section) =>
      section
        ?.map(({ header, payload }) => ({ header, attr: payload as Attribute }))
        .sort((a, b) => a.attr.priority - b.attr.priority) ?? []
  );
  const first = ([entry]: typeof bio): BioData | undefined =>
    entry && {
      body: entry.attr.data?.[MinimalProfileFields.BioId] as string,
      id: entry.attr.id,
      priority: entry.attr.priority,
    };

  return {
    bioData: first(bio),
    bioSummary: first(summary),
    experience: experience.map(({ header, attr }) => ({
      title: attr.data?.[MinimalProfileFields.ExperienceTitleId] as string,
      body: attr.data?.[MinimalProfileFields.ExperienceDecriptionId] as
        | string
        | Record<string, unknown>[],
      link: attr.data?.[MinimalProfileFields.ExperienceLinkId] as string,
      imageFileKey: attr.data?.[MinimalProfileFields.ExperienceImageFileKey] as string,
      imagePreviewThumbnail: header.fileMetadata.appData.previewThumbnail,
      lastModified: header.fileMetadata.updated,
      imageFileId: header.fileId,
      id: attr.id,
      priority: attr.priority,
    })),
  };
};

export const biographyQueryKey = (odinId?: string) => ['biography', odinId || ''];

export const useBiography = (props?: { odinId: string } | undefined) => {
  const { odinId } = props || {};

  const dotYouClient = useDotYouClientContext();
  const isAuthenticated = !!dotYouClient.getHostIdentity();
  const queryClient = useQueryClient();

  const fetchData: (odinId?: string) => Promise<BiographyData | undefined> = async () => {
    const fetchStaticData = async (): Promise<BiographyData | undefined> =>
      odinId ? undefined : publishedBiography(await GetFile(dotYouClient, 'sitedata.json'));

    const fetchDynamicData = async (): Promise<BiographyData | undefined> => {
      try {
        const biographyAttributes = (
          odinId
            ? await getProfileAttributesOverPeer(dotYouClient, odinId, BuiltInAttributes.FullBio)
            : await getProfileAttributes(
              dotYouClient,
              BuiltInProfiles.StandardProfileId,
              undefined,
              [BuiltInAttributes.FullBio]
            )
        )?.map((dsr) => {
          const attr = dsr.fileMetadata.appData.content;
          return {
            body: attr.data?.[MinimalProfileFields.BioId] as string,
            id: attr.id,
            priority: attr.priority,
          };
        });

        const longBiographyAttributes = (
          odinId
            ? await getProfileAttributesOverPeer(dotYouClient, odinId, BuiltInAttributes.Experience)
            : await getProfileAttributes(
              dotYouClient,
              BuiltInProfiles.StandardProfileId,
              undefined,
              [BuiltInAttributes.Experience]
            )
        )?.map((dsr) => {
          const attr = dsr.fileMetadata.appData.content;
          return {
            title: attr.data?.[MinimalProfileFields.ExperienceTitleId] as string,
            body: attr.data?.[MinimalProfileFields.ExperienceDecriptionId] as
              | string
              | Record<string, unknown>[],
            link: attr.data?.[MinimalProfileFields.ExperienceLinkId] as string,
            imageFileKey: attr.data?.[MinimalProfileFields.ExperienceImageFileKey] as string,
            imagePreviewThumbnail: dsr.fileMetadata.appData.previewThumbnail,
            lastModified: dsr.fileMetadata.updated,
            imageFileId: dsr.fileId,
            id: attr.id,
            priority: attr.priority,
          };
        });

        const bioSummaryAttributes = (
          odinId
            ? await getProfileAttributesOverPeer(dotYouClient, odinId, BuiltInAttributes.BioSummary)
            : await getProfileAttributes(
              dotYouClient,
              BuiltInProfiles.StandardProfileId,
              undefined,
              [BuiltInAttributes.BioSummary]
            )
        )?.map((dsr) => {
          const attr = dsr.fileMetadata.appData.content;
          return {
            body: attr.data?.[MinimalProfileFields.BioId] as string,
            id: attr.id,
            priority: attr.priority,
          };
        });

        return {
          bioData: biographyAttributes?.[0],
          bioSummary: bioSummaryAttributes?.[0],
          experience: longBiographyAttributes || [],
        };
      } catch (e) {
        console.error('failed to fetch dynamic data', e);
      }
    };

    const returnData = (await fetchStaticData()) ?? (await fetchDynamicData());

    if (isAuthenticated) {
      // We are authenticated, so we might have more data when fetching non-static data; Let's do so async with timeout to allow other static info to load and render
      setTimeout(async () => {
        const dynamicData = await fetchDynamicData();
        if (dynamicData) queryClient.setQueryData(biographyQueryKey(odinId), dynamicData);
      }, 500);
    }

    return returnData;
  };

  return useQuery({
    queryKey: biographyQueryKey(odinId),
    queryFn: () => fetchData(odinId),
    staleTime: 1000 * 60 * 60 * 24, // 24 hours
  });
};
