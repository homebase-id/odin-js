import { QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BuiltInAttributes,
  BuiltInProfiles,
  Attribute,
  AttributeConfig,
  homebaseFileToProfileAttribute,
  GetTargetDriveFromProfileId,
} from '@homebase-id/js-lib/profile';
import {
  GetFile,
  HomePageAttributes,
  HomePageConfig,
  ResponseEntry,
} from '@homebase-id/js-lib/public';
import { HomebaseFile, EmbeddedThumb, queryBatchCollection } from '@homebase-id/js-lib/core';
import { getHighestPrioAttributesFromMultiTypes } from '../../helpers/common';
import { useDotYouClientContext } from '../auth/useDotYouClientContext';

interface DefaultTemplateSettings {
  imageFileId: string;
  imageLastModified: number;
  colors: {
    name: string;
    id: string;
    light: Record<string, string>;
    dark: Record<string, string>;
  };
  favicon: { fileKey: string } | { emoji: string } | undefined;
  cardDesign?: string;
  /** The active site; without it the homepage is the theme's own */
  site?: unknown;
}

export interface ThemeCoverSettings extends DefaultTemplateSettings {
  themeId: '111';
  tagLine?: string;
  leadText?: string;
}

export interface ThemeWithTabsSettings extends DefaultTemplateSettings {
  themeId: '222' | '333';
  tabs?: 'true' | 'false';
  tabsOrder?: string[];
  headerImageKey?: string;
}

export interface ThemeLinksSettings extends DefaultTemplateSettings {
  themeId: '444';
  headerImageKey?: string;
}
export interface ThemeDisabledSettings extends DefaultTemplateSettings {
  themeId: '0';
}

export type TemplateSettings =
  | ThemeCoverSettings
  | ThemeLinksSettings
  | ThemeWithTabsSettings
  | ThemeDisabledSettings
  | undefined;

type OwnerSiteData = {
  nameId?: string;
  // every status the visitor can see, the one `status` shows first
  statuses?: { id: string; status: string }[];
  displayName?: string;
  firstName?: string;
  surName?: string;
  profileImageFileId?: string;
  profileImageFileKey?: string;
  profileImagePreviewThumbnail?: EmbeddedThumb;
  profileImageLastModified?: number;
  status?: string;
};

type HomeSiteData = {
  templateSettings?: TemplateSettings;
  headerPreviewThumbnail?: EmbeddedThumb;
};

type SiteData = {
  owner: OwnerSiteData;
  home: HomeSiteData;
};

export const SITE_DATA_QUERY_KEY = ['site-data'];

const pageLoadedAt = Date.now();

// The browser keeps this data between visits, so what an earlier page load saved is shown but fetched again
export const siteDataStaleTime = ({ state }: { state: { dataUpdatedAt: number } }) =>
  state.dataUpdatedAt < pageLoadedAt ? 0 : 1000 * 60 * 60; // 1 hour

export const useSiteData = () => {
  const queryClient = useQueryClient();
  const dotYouClient = useDotYouClientContext();
  const isAuthenticated = dotYouClient.isAuthenticated();

  const fetchData: () => Promise<SiteData> = async () => {
    const fileData = await GetFile(dotYouClient, 'sitedata.json');

    const parseOwnerData = async (
      nameAndPhotoAndStatusAttr?: HomebaseFile<Attribute>[],
      statuses?: OwnerSiteData['statuses']
    ): Promise<OwnerSiteData> => {
      const nameDsr = nameAndPhotoAndStatusAttr?.find(
        (attr) => attr.fileMetadata.appData.content.type === BuiltInAttributes.Name
      );
      const nameAttr = nameDsr?.fileMetadata.appData.content;

      const photoDsr = nameAndPhotoAndStatusAttr?.find(
        (attr) => attr.fileMetadata.appData.content.type === BuiltInAttributes.Photo
      );
      const photoAttr = photoDsr?.fileMetadata.appData.content;

      const statusDsr = nameAndPhotoAndStatusAttr?.find(
        (attr) => attr.fileMetadata.appData.content.type === BuiltInAttributes.Status
      );
      const statusAttr = statusDsr?.fileMetadata.appData.content;

      return {
        nameId: nameAttr?.id,
        statuses,
        displayName: nameAttr?.data?.displayName ?? window.location.hostname,
        firstName: nameAttr?.data?.givenName,
        surName: nameAttr?.data?.surname,
        profileImageFileId: photoDsr?.fileId,
        profileImageFileKey: photoAttr?.data?.profileImageKey,
        profileImagePreviewThumbnail: photoDsr?.fileMetadata?.appData?.previewThumbnail,
        profileImageLastModified: photoDsr?.fileMetadata.updated,
        status: statusAttr?.data?.status,
      };
    };

    const parseHomeData = async (
      homeAndThemeAttr?: HomebaseFile<Attribute>[]
    ): Promise<HomeSiteData> => {
      const themeAttribute = homeAndThemeAttr?.find(
        (attr) => attr.fileMetadata.appData.content.type === HomePageAttributes.Theme
      );

      return {
        templateSettings: {
          ...themeAttribute?.fileMetadata.appData.content?.data,
          imageFileId: themeAttribute?.fileId,
          imageLastModified: themeAttribute?.fileMetadata.updated,
        } as TemplateSettings,
        headerPreviewThumbnail: themeAttribute?.fileMetadata.appData.previewThumbnail,
      };
    };

    const getFullData = async () => {
      const INCLUDE_METADATA_HEADER = true;
      const ownerDrive = GetTargetDriveFromProfileId(BuiltInProfiles.StandardProfileId);
      const homeDrive = HomePageConfig.HomepageTargetDrive;

      /// Query batch collection to improve performance instead of higher level `AttributeDataProvider.getProfileAttributes`
      const collectionResult = await queryBatchCollection(dotYouClient, [
        {
          name: 'owner',
          queryParams: {
            targetDrive: ownerDrive,
            fileType: [AttributeConfig.AttributeFileType],
            groupId: [BuiltInProfiles.PersonalInfoSectionId],
            tagsMatchAtLeastOne: [
              BuiltInAttributes.Name,
              BuiltInAttributes.Photo,
              BuiltInAttributes.Status,
            ],
          },
          resultOptions: {
            includeMetadataHeader: INCLUDE_METADATA_HEADER,
            maxRecords: 10,
          },
        },
        {
          name: 'home',
          queryParams: {
            targetDrive: homeDrive,
            fileType: [AttributeConfig.AttributeFileType],
            tagsMatchAtLeastOne: [HomePageAttributes.Theme],
          },
          resultOptions: {
            includeMetadataHeader: INCLUDE_METADATA_HEADER,
            maxRecords: 10,
          },
        },
      ]);

      const resultMap = new Map(
        collectionResult.results.map((result) => {
          return [result.name, result.searchResults];
        })
      );

      const ownerAttr = await Promise.all(
        resultMap
          .get('owner')
          ?.map(
            async (dsr) =>
              await homebaseFileToProfileAttribute(
                dotYouClient,
                dsr,
                ownerDrive,
                INCLUDE_METADATA_HEADER
              )
          ) ?? []
      );
      const homeAttr = await Promise.all(
        resultMap
          .get('home')
          ?.map(
            async (dsr) =>
              await homebaseFileToProfileAttribute(
                dotYouClient,
                dsr,
                homeDrive,
                INCLUDE_METADATA_HEADER
              )
          ) ?? []
      );

      return {
        owner: await parseOwnerData(
          getHighestPrioAttributesFromMultiTypes(ownerAttr),
          toStatuses(
            rankStatuses(
              ownerAttr.filter(
                (attr) => attr?.fileMetadata.appData.content?.type === BuiltInAttributes.Status
              )
            ).map((attr) => attr.fileMetadata.appData.content)
          )
        ),
        home: await parseHomeData(getHighestPrioAttributesFromMultiTypes(homeAttr)),
      } as SiteData;
    };

    const staticData = {
      owner: await getOwnerDataStatic(fileData),
      home: await getHomeDataStatic(fileData),
    };

    if (!staticData.owner || !staticData.home || isAuthenticated) {
      try {
        return withPublishedSite(await getFullData(), staticData.home?.templateSettings);
      } catch (ex) {
        console.error('Fetching sitedata over api failed, fallback to static data', ex);
        return orSaved(staticData, queryClient.getQueryData<SiteData>(SITE_DATA_QUERY_KEY));
      }
    }

    return staticData as SiteData;
  };

  return useQuery({
    queryKey: SITE_DATA_QUERY_KEY,
    queryFn: fetchData,
    staleTime: siteDataStaleTime,
  });
};

/** What couldn't be read stays as the browser last saved it, rather than showing the site as empty */
export const orSaved = (read: Partial<SiteData>, saved?: SiteData): SiteData => ({
  owner: read.owner ?? saved?.owner ?? {},
  home: read.home ?? saved?.home ?? {},
});

/** Someone signed in sees the published site too; the api's only when what is published couldn't be read */
export const withPublishedSite = (data: SiteData, published: TemplateSettings): SiteData =>
  published
    ? {
        ...data,
        home: {
          ...data.home,
          templateSettings: data.home.templateSettings && {
            ...data.home.templateSettings,
            site: published.site,
          },
        },
      }
    : data;

export const invalidateSiteData = (queryClient: QueryClient) => {
  queryClient.invalidateQueries({ queryKey: SITE_DATA_QUERY_KEY });
};

// Best first, by the rule that picks the status the site shows
const rankStatuses = (
  attrs: (HomebaseFile<Attribute | undefined> | null)[]
): HomebaseFile<Attribute>[] => {
  const best = getHighestPrioAttributesFromMultiTypes(attrs)?.[0];
  return best ? [best, ...rankStatuses(attrs.filter((attr) => attr !== best))] : [];
};

const toStatuses = (attrs: (Attribute | undefined)[]) =>
  attrs.flatMap((attr) =>
    attr?.id && attr.data?.status ? [{ id: attr.id, status: attr.data.status as string }] : []
  );

const getOwnerDataStatic = (fileData: Map<string, ResponseEntry[]>): OwnerSiteData | undefined =>
  fileData.get('name')?.[0]?.payload && fileData.get('photo')?.[0]?.payload
    ? publishedOwner(fileData)
    : undefined;

const publishedOwner = (fileData: Map<string, ResponseEntry[]>): OwnerSiteData => {
  const nameAttr = fileData.get('name')?.[0]?.payload as Attribute | undefined;
  const photoAttrHeader = fileData.get('photo')?.[0]?.header;
  const photoAttr = fileData.get('photo')?.[0]?.payload as Attribute | undefined;
  const statusAttr = fileData.get('status')?.[0]?.payload as Attribute | undefined;

  return {
    nameId: nameAttr?.id,
    statuses: toStatuses(
      fileData.get('status')?.map((entry) => entry.payload as Attribute | undefined) ?? []
    ),
    displayName: nameAttr?.data?.displayName,
    firstName: nameAttr?.data?.givenName,
    surName: nameAttr?.data?.surname,
    profileImageFileId: photoAttrHeader?.fileId,
    profileImageFileKey: photoAttr?.data?.profileImageKey,
    profileImagePreviewThumbnail: photoAttrHeader?.fileMetadata.appData.previewThumbnail,
    profileImageLastModified: photoAttrHeader?.fileMetadata.updated,
    status: statusAttr?.data?.status,
  };
};

/** All there is for someone who isn't signed in, also when the owner has no name or photo for them */
export const publishedSiteData = (fileData: Map<string, ResponseEntry[]>): SiteData => {
  const owner = publishedOwner(fileData);
  return {
    owner: { ...owner, displayName: owner.displayName ?? window.location.hostname },
    home: getHomeDataStatic(fileData) ?? {},
  };
};

const getHomeDataStatic = (fileData: Map<string, ResponseEntry[]>): HomeSiteData | undefined => {
  // File based response if available
  if (fileData.has('theme')) {
    const entry = fileData.get('theme')?.[0];
    const themeAttribute = entry?.payload as Attribute;
    if (themeAttribute) {
      return {
        templateSettings: {
          ...themeAttribute?.data,
          imageFileId: entry?.header?.fileId,
          imageLastModified: entry?.header?.fileMetadata.updated,
        } as TemplateSettings,
        headerPreviewThumbnail: entry?.header?.fileMetadata.appData.previewThumbnail,
      };
    }
  }
};
