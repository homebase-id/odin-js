import {
  DEFAULT_PAYLOAD_KEY,
  EmbeddedThumb,
  getFileHeader,
  getPayloadAsJson,
  HomebaseFile,
  MAX_HEADER_CONTENT_BYTES,
  patchFile,
  PayloadFile,
  queryBatch,
  SecurityGroupType,
  uploadFile,
} from '../../core/core';
import { DotYouClient } from '../../core/DotYouClient';
import {
  jsonStringify64,
  stringToUint8Array,
  tryJsonParse,
  uint8ArrayToBase64,
} from '../../helpers/DataUtil';
import { Attribute, getProfileAttributes } from '../../profile/profile';
import { HomePageAttributes, HomePageConfig, HomePageThemeFields } from './HomeTypes';

const DRIVE = HomePageConfig.HomepageTargetDrive;

/** What a list of sites needs, always in the header; the picture is the file's `previewThumbnail` */
export type SiteInfo = {
  name: string;
  /** The id of the template it came from */
  template?: string;
};
/** `site` is the site as JSON, as the website's FORMAT.md describes it */
export type OwnSite = SiteInfo & { site: unknown };

const hasPages = (site: unknown) => {
  const pages = (site as { pages?: unknown } | null | undefined)?.pages;
  return Array.isArray(pages) && pages.length > 0;
};
const fitsHeader = (json: string) =>
  uint8ArrayToBase64(stringToUint8Array(json)).length < MAX_HEADER_CONTENT_BYTES;
const jsonPayload = (json: string): PayloadFile => ({
  key: DEFAULT_PAYLOAD_KEY,
  payload: new Blob([stringToUint8Array(json)], { type: 'application/json' }),
});
const hasDefaultPayload = ({ fileMetadata }: HomebaseFile<unknown>) =>
  !!fileMetadata.payloads?.some((payload) => payload.key === DEFAULT_PAYLOAD_KEY);

const withContent = <T>(file: HomebaseFile<unknown>, content: T): HomebaseFile<T> => ({
  ...file,
  fileMetadata: {
    ...file.fileMetadata,
    appData: { ...file.fileMetadata.appData, content },
  },
});

/** The owner's sites, the newest first, from their headers alone */
export const getOwnSites = async (
  dotYouClient: DotYouClient
): Promise<HomebaseFile<SiteInfo>[]> => {
  const { searchResults } = await queryBatch(
    dotYouClient,
    { targetDrive: DRIVE, fileType: [HomePageConfig.SiteFileType] },
    { maxRecords: 1000, includeMetadataHeader: true },
    { decrypt: true }
  );
  return searchResults.map((file) => {
    const { name, template } = tryJsonParse<SiteInfo>(file.fileMetadata.appData.content);
    return withContent(file, { name, template });
  });
};

export const getOwnSite = async (
  dotYouClient: DotYouClient,
  fileId: string
): Promise<HomebaseFile<OwnSite> | null> => {
  const file = await getFileHeader<OwnSite>(dotYouClient, DRIVE, fileId);
  if (file?.fileMetadata.appData.fileType !== HomePageConfig.SiteFileType) return null;
  if (!hasDefaultPayload(file)) return file;

  const large = await getPayloadAsJson<Pick<OwnSite, 'site'>>(
    dotYouClient,
    DRIVE,
    fileId,
    DEFAULT_PAYLOAD_KEY,
    { header: file, lastModified: file.fileMetadata.updated }
  );
  return large && withContent(file, { ...file.fileMetadata.appData.content, site: large.site });
};

/** Private: only the owner can read it. Replaces the whole of `fileId`, picture included, or adds a site without one. */
export const saveOwnSite = async (
  dotYouClient: DotYouClient,
  { name, template, site }: OwnSite,
  options?: { fileId?: string; versionTag?: string; previewThumbnail?: EmbeddedThumb }
): Promise<{ fileId: string; versionTag: string }> => {
  const whole = jsonStringify64({ name, template, site });
  const isSmall = fitsHeader(whole);
  const result = await uploadFile(
    dotYouClient,
    { storageOptions: { drive: DRIVE, overwriteFileId: options?.fileId } },
    {
      versionTag: options?.versionTag,
      allowDistribution: false,
      isEncrypted: true,
      accessControlList: { requiredSecurityGroup: SecurityGroupType.Owner },
      appData: {
        fileType: HomePageConfig.SiteFileType,
        content: isSmall ? whole : jsonStringify64({ name, template }),
        previewThumbnail: options?.previewThumbnail,
      },
    },
    isSmall ? [] : [jsonPayload(jsonStringify64({ site }))],
    undefined,
    true
  );
  if (!result) throw new Error('The site was not saved');
  return { fileId: result.file.fileId, versionTag: result.newVersionTag };
};

type ThemeData = Record<string, unknown>;

/** Changes the homepage's settings and nothing else of them: their pictures, access and header stay as they are */
const changeTheme = async (
  dotYouClient: DotYouClient,
  change: (data: ThemeData) => ThemeData
): Promise<void> => {
  const [theme] = await getProfileAttributes(
    dotYouClient,
    HomePageConfig.DefaultDriveId,
    undefined,
    [HomePageAttributes.Theme]
  );
  const attribute: Attribute | undefined = theme?.fileMetadata.appData.content;
  // Also when they can't be read: saving would lose them
  if (!attribute?.id) throw new Error('There are no homepage settings to change');

  const json = jsonStringify64({ ...attribute, data: change(attribute.data ?? {}) });
  const isSmall = fitsHeader(json);
  const { versionTag, isEncrypted, appData } = theme.fileMetadata;
  await patchFile(
    dotYouClient,
    isEncrypted ? theme.sharedSecretEncryptedKeyHeader : undefined,
    {
      locale: 'local',
      file: { fileId: theme.fileId, targetDrive: DRIVE },
      versionTag,
    },
    {
      versionTag,
      allowDistribution: false,
      isEncrypted,
      accessControlList: theme.serverMetadata?.accessControlList,
      appData: {
        uniqueId: appData.uniqueId,
        tags: appData.tags,
        fileType: appData.fileType,
        dataType: appData.dataType,
        userDate: appData.userDate,
        groupId: appData.groupId,
        archivalStatus: appData.archivalStatus,
        content: isSmall ? json : undefined,
        previewThumbnail: appData.previewThumbnail,
      },
    },
    isSmall ? [] : [jsonPayload(json)],
    undefined,
    isSmall && hasDefaultPayload(theme) ? [{ key: DEFAULT_PAYLOAD_KEY }] : [],
    () => changeTheme(dotYouClient, change)
  );
};

/** Makes a copy of the site the homepage. Changing the site changes nothing there until it is activated again. */
export const activateSite = async (dotYouClient: DotYouClient, fileId: string): Promise<void> => {
  const file = await getOwnSite(dotYouClient, fileId);
  if (!file) throw new Error('The site to activate was not found');
  const { site } = file.fileMetadata.appData.content;
  // It would take the homepage down
  if (!hasPages(site)) throw new Error('The site to activate has no pages');
  await changeTheme(dotYouClient, (data) => ({
    ...data,
    [HomePageThemeFields.Site]: site,
    [HomePageThemeFields.SiteId]: fileId,
  }));
};

/** Back to the homepage of the theme; the sites stay */
export const activateClassic = (dotYouClient: DotYouClient): Promise<void> =>
  changeTheme(dotYouClient, (data) => ({
    ...data,
    [HomePageThemeFields.Site]: undefined,
    [HomePageThemeFields.SiteId]: undefined,
  }));
