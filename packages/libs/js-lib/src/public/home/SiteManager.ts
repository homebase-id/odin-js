import {
  DEFAULT_PAYLOAD_KEY,
  EmbeddedThumb,
  deleteFile,
  getFileHeader,
  getPayloadBytes,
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
  byteArrayToString,
  jsonStringify64,
  stringToUint8Array,
  tryJsonParse,
  uint8ArrayToBase64,
} from '../../helpers/DataUtil';
import { Attribute, AttributeConfig, getProfileAttributes } from '../../profile/profile';
import { type FreePage, type FreePageFile, problemsOfPage } from './FreePage';
import { HomePageAttributes, HomePageConfig, HomePageThemeFields } from './HomeTypes';

const DRIVE = HomePageConfig.HomepageTargetDrive;

/** What a list of sites needs, always in the header; the picture is the file's `previewThumbnail` */
export type SiteInfo = {
  name: string;
  /** The id of the template it came from */
  template?: string;
  /** A free page (HTML); without it, a site made of blocks (JSON) */
  kind?: typeof PAGE;
};
/** `site` is the site as JSON, as the website's FORMAT.md describes it */
export type BlockSite = { name: string; template?: string; kind?: undefined; site: unknown };
/** The website's FREE-PAGE.md says what a page can have */
export type PageSite = { name: string; kind: typeof PAGE } & FreePage;
export type OwnSite = BlockSite | PageSite;

const PAGE = 'page';
// The server knows the document by its key, and every other payload as a file with its name in descriptorContent
const DOCUMENT_KEY = 'page_htm';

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

const pagePayloads = ({ document, files }: FreePage): PayloadFile[] => [
  // As plain text: anyone can open the public copy's document itself, and it isn't cleaned
  { key: DOCUMENT_KEY, payload: new Blob([stringToUint8Array(document)], { type: 'text/plain' }) },
  ...files.map(({ name, content }, index) => ({
    key: `file_${String(index + 1).padStart(3, '0')}`,
    payload: content,
    descriptorContent: name,
  })),
];
/** The document and files of a page, or null when any of it isn't there; throws when it can't be read */
const readPage = async (
  dotYouClient: DotYouClient,
  file: HomebaseFile<unknown>
): Promise<FreePage | null> => {
  const payloads = await Promise.all(
    (file.fileMetadata.payloads ?? []).map(async (payload) => {
      const { key, lastModified } = payload;
      const options = { header: file, lastModified, throwOnError: true };
      const read = await getPayloadBytes(dotYouClient, DRIVE, file.fileId, key, options);
      return { ...payload, bytes: read?.bytes };
    })
  );
  const document = payloads.find(({ key }) => key === DOCUMENT_KEY)?.bytes;
  if (!document || payloads.some(({ bytes }) => !bytes)) return null;
  const files = payloads.flatMap(
    ({ bytes, contentType, descriptorContent: name }): FreePageFile[] =>
      bytes && name ? [{ name, content: new Blob([bytes], { type: contentType }) }] : []
  );
  return { document: byteArrayToString(document), files };
};

/** The page visitors see while it is the active site */
export const getPublicPage = async (
  dotYouClient: DotYouClient,
  fileId: string
): Promise<FreePage | null> => {
  const file = await getFileHeader(dotYouClient, DRIVE, fileId);
  return file?.fileMetadata.appData.fileType === HomePageConfig.PublicPageFileType
    ? readPage(dotYouClient, file)
    : null;
};

const checkPage = async (page: FreePage) => {
  const problems = await problemsOfPage(page);
  if (problems.length) throw new Error(problems.join('\n'));
};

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
    const { name, template, kind } = tryJsonParse<SiteInfo>(file.fileMetadata.appData.content);
    return withContent(file, { name, template, kind });
  });
};

export const getOwnSite = async (
  dotYouClient: DotYouClient,
  fileId: string
): Promise<HomebaseFile<OwnSite> | null> => {
  const file = await getFileHeader<OwnSite>(dotYouClient, DRIVE, fileId);
  if (file?.fileMetadata.appData.fileType !== HomePageConfig.SiteFileType) return null;
  const { content } = file.fileMetadata.appData;
  if (content.kind === PAGE) {
    const page = await readPage(dotYouClient, file);
    return page && withContent(file, { name: content.name, kind: PAGE, ...page });
  }
  if (!hasDefaultPayload(file)) return file;

  const large = await getPayloadAsJson<Pick<BlockSite, 'site'>>(
    dotYouClient,
    DRIVE,
    fileId,
    DEFAULT_PAYLOAD_KEY,
    { header: file, lastModified: file.fileMetadata.updated, throwOnError: true }
  );
  return large && withContent(file, { ...content, site: large.site });
};

const toStored = async (own: OwnSite): Promise<{ content: string; payloads: PayloadFile[] }> => {
  if (own.kind === PAGE) {
    await checkPage(own);
    return {
      content: jsonStringify64({ name: own.name, kind: PAGE }),
      payloads: pagePayloads(own),
    };
  }
  const { name, template, site } = own;
  const whole = jsonStringify64({ name, template, site });
  if (fitsHeader(whole)) return { content: whole, payloads: [] };
  return {
    content: jsonStringify64({ name, template }),
    payloads: [jsonPayload(jsonStringify64({ site }))],
  };
};

/** Private: only the owner can read it. Replaces the whole of `fileId`, picture included, or adds a site without one. */
export const saveOwnSite = async (
  dotYouClient: DotYouClient,
  site: OwnSite,
  options?: { fileId?: string; versionTag?: string; previewThumbnail?: EmbeddedThumb }
): Promise<{ fileId: string; versionTag: string }> => {
  const { content, payloads } = await toStored(site);
  if (options?.fileId) {
    const file = await getFileHeader<SiteInfo>(dotYouClient, DRIVE, options.fileId);
    if (file?.fileMetadata.appData.fileType !== HomePageConfig.SiteFileType)
      throw new Error('The site to replace was not found');
    if (file.fileMetadata.appData.content.kind !== site.kind)
      throw new Error(
        'A page can only take the place of a page, and a site of blocks of one of blocks'
      );
  }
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
        content,
        previewThumbnail: options?.previewThumbnail,
      },
    },
    payloads,
    undefined,
    true
  );
  if (!result) throw new Error('The site was not saved');
  return { fileId: result.file.fileId, versionTag: result.newVersionTag };
};

/** The Theme attribute, or undefined when there is none; throws when there is one that can't be read */
const getTheme = async (
  dotYouClient: DotYouClient
): Promise<HomebaseFile<Attribute> | undefined> => {
  const type = HomePageAttributes.Theme;
  const drive = HomePageConfig.DefaultDriveId;
  const [theme] = await getProfileAttributes(dotYouClient, drive, undefined, [type]);
  if (theme?.fileMetadata.appData.content?.id) return theme;

  const { searchResults } = await queryBatch(
    dotYouClient,
    {
      targetDrive: DRIVE,
      fileType: [AttributeConfig.AttributeFileType],
      tagsMatchAtLeastOne: [type],
    },
    { maxRecords: 1, includeMetadataHeader: false }
  );
  if (theme || searchResults.length) throw new Error('The homepage settings can’t be read');
  return undefined;
};

/** What the Theme attribute says of the homepage; `site` is the active one, which visitors get, and `siteId` its file */
export type HomepageSettings = {
  themeId?: string;
  site?: unknown;
  siteId?: string;
  [field: string]: unknown;
};
/** The homepage's settings as they are now, or undefined when there are none; throws when they can't be read */
export const getHomepageSettings = async (
  dotYouClient: DotYouClient
): Promise<HomepageSettings | undefined> =>
  (await getTheme(dotYouClient))?.fileMetadata.appData.content?.data;

/** The public file of the active site, when that is a free page: the server sends it at `/` itself */
export const publicPageOf = (site: unknown): string | undefined => {
  const { kind, fileId } = (site ?? {}) as { kind?: unknown; fileId?: unknown };
  return kind === PAGE && typeof fileId === 'string' ? fileId : undefined;
};

/** Changes the homepage's settings and nothing else of them: their pictures, access and header stay as they are */
const changeTheme = async (
  dotYouClient: DotYouClient,
  change: (data: HomepageSettings) => HomepageSettings
): Promise<void> => {
  const theme = await getTheme(dotYouClient);
  if (!theme) throw new Error('There are no homepage settings to change');
  const attribute = theme.fileMetadata.appData.content;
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

const uploadPublicCopy = async (dotYouClient: DotYouClient, page: FreePage): Promise<string> => {
  const result = await uploadFile(
    dotYouClient,
    { storageOptions: { drive: DRIVE } },
    {
      allowDistribution: false,
      isEncrypted: false,
      accessControlList: { requiredSecurityGroup: SecurityGroupType.Anonymous },
      appData: { fileType: HomePageConfig.PublicPageFileType },
    },
    pagePayloads(page),
    undefined,
    false
  );
  if (!result) throw new Error('The page was not published');
  return result.file.fileId;
};

/** The ids of all public copies */
const getPublicCopies = async (dotYouClient: DotYouClient): Promise<string[]> => {
  const { searchResults } = await queryBatch(
    dotYouClient,
    { targetDrive: DRIVE, fileType: [HomePageConfig.PublicPageFileType] },
    { maxRecords: 1000, includeMetadataHeader: true }
  );
  return searchResults.map(({ fileId }) => fileId);
};

const withActive = (data: HomepageSettings, site?: unknown, siteId?: string): HomepageSettings => ({
  ...data,
  [HomePageThemeFields.Site]: site,
  [HomePageThemeFields.SiteId]: siteId,
});

const readSite = async (dotYouClient: DotYouClient, siteId: string): Promise<OwnSite> => {
  const site = (await getOwnSite(dotYouClient, siteId))?.fileMetadata.appData.content;
  if (!site) throw new Error('The site to activate was not found');
  if (site.kind === PAGE) await checkPage(site);
  // It would take the homepage down
  else if (!hasPages(site.site)) throw new Error('The site to activate has no pages');
  return site;
};

/** What the settings hold of a site; a page gets a public copy for it */
const toActive = async (dotYouClient: DotYouClient, site: OwnSite): Promise<unknown> =>
  site.kind === PAGE
    ? { kind: PAGE, fileId: await uploadPublicCopy(dotYouClient, site) }
    : site.site;

/** The server said no, so nothing comes of it any more; without an answer it can still happen */
const isRefused = (error: unknown): boolean => {
  const status = (error as { response?: { status?: number } } | undefined)?.response?.status;
  return !!status && status < 500;
};

/**
 * Changes the settings, or returns why that failed. A save whose answer was lost can still arrive, and name a copy that is
 * deleted by then. So the settings are saved once more as they are: the server refuses a save made for a version before
 * that. Throws when that fails too, and nothing may be deleted.
 */
const trySave = async (
  dotYouClient: DotYouClient,
  change: (data: HomepageSettings) => HomepageSettings
): Promise<unknown> => {
  try {
    await changeTheme(dotYouClient, change);
  } catch (error) {
    if (!isRefused(error))
      await changeTheme(dotYouClient, (data) => data).catch(() => {
        throw error;
      });
    return error;
  }
};

const readHomepage = async (dotYouClient: DotYouClient) => {
  // In this order: a copy that the settings name after they were read isn't among these
  const copies = await getPublicCopies(dotYouClient);
  return { copies, settings: await getHomepageSettings(dotYouClient) };
};

const MAX_REMADE = 3;
const MAX_TURNS = 10;
/**
 * Makes the public copies agree with the settings, and returns those: every copy goes but the one they name, and that
 * one has to be there. Two sites that are activated at the same moment can delete each other's copy: then it is made
 * again, and after `MAX_REMADE` tries the homepage goes back to the one without a site.
 */
const tidy = async (dotYouClient: DotYouClient): Promise<HomepageSettings | undefined> => {
  let error: unknown = new Error('The homepage keeps changing');
  let remade = 0;
  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    const now = await readHomepage(dotYouClient).catch((e) => void (error = e));
    if (!now) continue;
    const { copies, settings } = now;
    const activeId = publicPageOf(settings?.site);
    const former = copies.filter((fileId) => fileId !== activeId);
    // Someone else can have deleted one just before: the next turn sees
    await Promise.all(
      former.map((fileId) =>
        deleteFile(dotYouClient, DRIVE, fileId, undefined, undefined, undefined, true)
      )
    ).catch((e) => (error = e));
    const isMissing = !!activeId && !copies.includes(activeId);
    if (!isMissing && !former.length) return settings;
    if (!isMissing) continue;

    const siteId = settings?.siteId;
    const isLast = !siteId || remade++ === MAX_REMADE;
    const site = isLast
      ? undefined
      : await readSite(dotYouClient, siteId)
          .then((own) => toActive(dotYouClient, own))
          .catch(() => undefined);
    // Whatever comes of it, the next turn sees; a save that arrives late is too late by then, or is what it finds
    if (site || isLast)
      await changeTheme(dotYouClient, (data) =>
        publicPageOf(data.site) === activeId
          ? withActive(data, site, site ? siteId : undefined)
          : data
      ).catch(() => undefined);
  }
  throw error;
};

const unsure = (error: unknown) =>
  new Error(
    `The homepage may have changed, and a page it had before, or a copy of the new one, may still be public. Try again: that removes it. (${(error as Error).message})`
  );

const activate = async (dotYouClient: DotYouClient, siteId?: string): Promise<void> => {
  const own = siteId ? await readSite(dotYouClient, siteId) : undefined;
  if (!(await getHomepageSettings(dotYouClient)))
    throw new Error('There are no homepage settings to change');

  let site: unknown;
  let error: unknown;
  let settings: HomepageSettings | undefined;
  try {
    try {
      site = own && (await toActive(dotYouClient, own));
    } catch (e) {
      error = e;
    }
    error ??= await trySave(dotYouClient, (data) => withActive(data, site, siteId));
    settings = await tidy(dotYouClient);
  } catch (e) {
    throw unsure(error ?? e);
  }
  // Only the answer can have been lost: the settings tell
  const isSaved =
    settings?.siteId === siteId && jsonStringify64(settings?.site) === jsonStringify64(site);
  if (error && !isSaved) throw isRefused(error) ? error : unsure(error);
  if (siteId && !settings?.siteId)
    throw new Error(
      'The homepage was changed twice at the same moment, and is the one without a site of your own now. Try again.'
    );
};

/** Makes a copy of the site the homepage. Changing the site changes nothing there until it is activated again. */
export const activateSite = (dotYouClient: DotYouClient, fileId: string): Promise<void> =>
  activate(dotYouClient, fileId);

/** Back to the homepage of the theme; the sites stay */
export const activateClassic = (dotYouClient: DotYouClient): Promise<void> =>
  activate(dotYouClient);
