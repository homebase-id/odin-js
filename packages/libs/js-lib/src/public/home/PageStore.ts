import {
  DEFAULT_PAYLOAD_KEY,
  deleteFile,
  EmbeddedThumb,
  getFileHeader,
  getPayloadAsJson,
  getPayloadBytes,
  HomebaseFile,
  PayloadFile,
  queryBatch,
  SecurityGroupType,
  uploadFile,
} from '../../core/core';
import { DotYouClient } from '../../core/DotYouClient';
import { byteArrayToString, jsonStringify64, stringToUint8Array } from '../../helpers/DataUtil';
import { sha256Hex } from '../../helpers/HashUtil';
import type { FreePage, FreePageFile } from './FreePage';
import { HomePageConfig } from './HomeTypes';

const DRIVE = HomePageConfig.HomepageTargetDrive;
// The server reads both payloads of a public page, and gives a file the address of its default payload
const DOCUMENT_KEY = 'page_htm';
const FILE_LIST_KEY = 'page_files';

/** A page is stored as it was saved, for its owner alone, and as visitors get it while it is the active site */
export const SAVED = {
  page: HomePageConfig.SiteFileType,
  file: HomePageConfig.SiteAssetFileType,
  isEncrypted: true,
  visibleTo: SecurityGroupType.Owner,
};
export const PUBLIC: typeof SAVED = {
  page: HomePageConfig.PublicPageFileType,
  file: HomePageConfig.PublicAssetFileType,
  isEncrypted: false,
  visibleTo: SecurityGroupType.Anonymous,
};

/** One of the page's files, in the list the page has of them: a file of its own, which never changes */
export type ListedFile = { name: string; fileId: string; type: string; hash: string };
/** A file to store: one that is there already, or its content */
export type FileToStore = Omit<ListedFile, 'fileId'> &
  ({ fileId: string; content?: undefined } | { fileId?: undefined; content: Blob });

const AT_ONCE = 6;
/** A few at a time. After one fails no other is started, and those underway are waited for. */
const mapFew = async <T, R>(items: T[], step: (item: T) => Promise<R>): Promise<R[]> => {
  const results: R[] = [];
  const errors: unknown[] = [];
  let next = 0;
  const work = async () => {
    while (next < items.length && !errors.length) {
      const index = next++;
      await step(items[index]).then(
        (result) => (results[index] = result),
        (error) => errors.push(error)
      );
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  if (errors.length) throw errors[0];
  return results;
};

/** For good; one that is gone already is fine */
export const deletePageFiles = async (dotYouClient: DotYouClient, fileIds: string[]) => {
  await mapFew(fileIds, (fileId) =>
    deleteFile(dotYouClient, DRIVE, fileId, undefined, undefined, undefined, true)
  );
};

const store = async (
  dotYouClient: DotYouClient,
  place: typeof SAVED,
  file: {
    fileType: number;
    groupId: string;
    payloads: PayloadFile[];
    content?: string;
    previewThumbnail?: EmbeddedThumb;
    replaces?: { fileId: string; versionTag: string };
  }
): Promise<{ fileId: string; versionTag: string }> => {
  const { fileType, groupId, content, previewThumbnail, payloads, replaces } = file;
  const result = await uploadFile(
    dotYouClient,
    { storageOptions: { drive: DRIVE, overwriteFileId: replaces?.fileId } },
    {
      versionTag: replaces?.versionTag,
      allowDistribution: false,
      isEncrypted: place.isEncrypted,
      accessControlList: { requiredSecurityGroup: place.visibleTo },
      appData: { fileType, groupId, content, previewThumbnail },
    },
    payloads,
    undefined,
    place.isEncrypted
  );
  if (!result) throw new Error('The page was not saved');
  return { fileId: result.file.fileId, versionTag: result.newVersionTag };
};

export const findSame = (file: { type: string; hash: string }, known: ListedFile[]) =>
  known.find(({ type, hash }) => type === file.type && hash === file.hash);

/** The files as they are to be stored: one of `known` with the same content is used again */
export const reuseFiles = (files: FreePageFile[], known: ListedFile[]): Promise<FileToStore[]> =>
  mapFew(files, async ({ name, content }) => {
    const { type } = content;
    const hash = await sha256Hex(new Uint8Array(await content.arrayBuffer()));
    const same = findSame({ type, hash }, known);
    return same ? { name, type, hash, fileId: same.fileId } : { name, type, hash, content };
  });

/** The server said no, so nothing comes of it any more; without an answer it can still happen */
export const isRefused = (error: unknown): boolean => {
  const status = (error as { response?: { status?: number } } | undefined)?.response?.status;
  return !!status && status < 500;
};

const textPayload = (key: string, type: string, text: string): PayloadFile => ({
  key,
  payload: new Blob([stringToUint8Array(text)], { type }),
});

/** Stores the files that aren't there yet, and then the page that lists them */
export const storePage = async (
  dotYouClient: DotYouClient,
  place: typeof SAVED,
  page: { document: string; files: FileToStore[]; groupId: string },
  options?: Pick<Parameters<typeof store>[2], 'content' | 'previewThumbnail' | 'replaces'>
): Promise<{ fileId: string; versionTag: string; files: ListedFile[] }> => {
  const { groupId } = page;
  const added: string[] = [];
  let isPageSent = false;
  try {
    const files = await mapFew(page.files, async (file): Promise<ListedFile> => {
      if (!file.content) return file;
      const { name, type, hash, content } = file;
      const payloads = [{ key: DEFAULT_PAYLOAD_KEY, payload: content }];
      const { fileId } = await store(dotYouClient, place, {
        fileType: place.file,
        groupId,
        payloads,
      });
      added.push(fileId);
      return { name, fileId, type, hash };
    });
    const payloads = [
      // As plain text: anyone can open the public copy's document itself, and it isn't cleaned
      textPayload(DOCUMENT_KEY, 'text/plain', page.document),
      textPayload(FILE_LIST_KEY, 'application/json', jsonStringify64(files)),
    ];
    isPageSent = true;
    const stored = { ...options, fileType: place.page, groupId, payloads };
    return { ...(await store(dotYouClient, place, stored)), files };
  } catch (error) {
    // A page whose answer was lost can be there, and need them
    if (!isPageSent || isRefused(error))
      await deletePageFiles(dotYouClient, added).catch(() => undefined);
    throw error;
  }
};

const payloadOptions = (file: HomebaseFile<unknown>, key: string) => ({
  header: file,
  lastModified: file.fileMetadata.payloads?.find((payload) => payload.key === key)?.lastModified,
  throwOnError: true,
});

/** The files of a page, or null when it has no list of them; throws when it can't be read */
export const readFileList = async (
  dotYouClient: DotYouClient,
  page: HomebaseFile<unknown>
): Promise<ListedFile[] | null> => {
  const options = payloadOptions(page, FILE_LIST_KEY);
  const files = await getPayloadAsJson<ListedFile[]>(
    dotYouClient,
    DRIVE,
    page.fileId,
    FILE_LIST_KEY,
    options
  );
  return Array.isArray(files) ? files : null;
};

/** The document and the list of files of a page, or null when one isn't there; throws when it can't be read */
export const readStoredPage = async (
  dotYouClient: DotYouClient,
  page: HomebaseFile<unknown>
): Promise<{ document: string; files: ListedFile[] } | null> => {
  const options = payloadOptions(page, DOCUMENT_KEY);
  const [document, files] = await Promise.all([
    getPayloadBytes(dotYouClient, DRIVE, page.fileId, DOCUMENT_KEY, options),
    readFileList(dotYouClient, page),
  ]);
  return document && files ? { document: byteArrayToString(document.bytes), files } : null;
};

/** What is in the files, or null when one isn't there; throws when one can't be read */
export const readFiles = async (
  dotYouClient: DotYouClient,
  files: ListedFile[]
): Promise<FreePageFile[] | null> => {
  const read = await mapFew(files, async ({ name, fileId, type }) => {
    const header = await getFileHeader(dotYouClient, DRIVE, fileId);
    if (!header) return null;
    const options = payloadOptions(header, DEFAULT_PAYLOAD_KEY);
    const payload = await getPayloadBytes(
      dotYouClient,
      DRIVE,
      fileId,
      DEFAULT_PAYLOAD_KEY,
      options
    );
    return payload && { name, content: new Blob([payload.bytes], { type }) };
  });
  return read.every((file) => !!file) ? read : null;
};

export const readPage = async (
  dotYouClient: DotYouClient,
  page: HomebaseFile<unknown>
): Promise<FreePage | null> => {
  const stored = await readStoredPage(dotYouClient, page);
  const files = stored && (await readFiles(dotYouClient, stored.files));
  return files && { document: stored.document, files };
};

const queryAll = async (
  dotYouClient: DotYouClient,
  params: { fileType: number[]; groupId?: string[] }
): Promise<HomebaseFile[]> => {
  const all: HomebaseFile[] = [];
  const maxRecords = 1000;
  let cursorState: string | undefined;
  for (;;) {
    const page = await queryBatch(
      dotYouClient,
      { targetDrive: DRIVE, ...params },
      { cursorState, maxRecords, includeMetadataHeader: false }
    );
    all.push(...page.searchResults);
    if (page.searchResults.length < maxRecords) return all;
    cursorState = page.cursorState;
  }
};

/** The ids of all that is public of any page, and of its files */
export const getPublicFiles = async (dotYouClient: DotYouClient): Promise<string[]> =>
  (await queryAll(dotYouClient, { fileType: [PUBLIC.page, PUBLIC.file] })).map(
    ({ fileId }) => fileId
  );

const DAY = 24 * 60 * 60 * 1000;
/**
 * Deletes the files of a saved page that it had before and has no more, and those that a save left behind that didn't
 * get through. One that is new and unknown can be of another save that is underway.
 */
export const tidySavedFiles = async (
  dotYouClient: DotYouClient,
  groupId: string,
  files: ListedFile[],
  former: ListedFile[]
): Promise<void> => {
  const ids = (list: ListedFile[]) => new Set(list.map(({ fileId }) => fileId));
  const [used, before] = [ids(files), ids(former)];
  const stored = await queryAll(dotYouClient, { fileType: [SAVED.file], groupId: [groupId] });
  const left = stored.filter(
    ({ fileId, fileMetadata: { created } }) =>
      !used.has(fileId) && (before.has(fileId) || created < Date.now() - DAY)
  );
  await deletePageFiles(
    dotYouClient,
    left.map(({ fileId }) => fileId)
  );
};
