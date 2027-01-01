import {
  DEFAULT_PAYLOAD_KEY,
  deleteFile,
  EmbeddedThumb,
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

/** For good. One that can't be deleted doesn't keep the others, and is told at the end. */
export const deleteForGood = async (dotYouClient: DotYouClient, fileIds: string[]) => {
  const errors: unknown[] = [];
  await mapFew(fileIds, (fileId) =>
    deleteFile(dotYouClient, DRIVE, fileId, undefined, undefined, undefined, true).catch((error) =>
      errors.push(error)
    )
  );
  if (errors.length) throw errors[0];
};

export type StoreOptions = {
  content?: string;
  previewThumbnail?: EmbeddedThumb;
  /** Without its version tag, whatever version is there */
  replaces?: { fileId?: string; versionTag?: string };
};
export const store = async (
  dotYouClient: DotYouClient,
  place: typeof SAVED,
  file: StoreOptions & { fileType: number; groupId?: string; payloads: PayloadFile[] }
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
  if (!result) throw new Error('The site was not saved');
  return { fileId: result.file.fileId, versionTag: result.newVersionTag };
};

const reuse = ({ name, type, hash }: Omit<ListedFile, 'fileId'>, known: ListedFile[]) => {
  const same = known.find((one) => type === one.type && hash === one.hash);
  return same && { name, type, hash, fileId: same.fileId };
};
/** The files as they are to be stored: one of `known` with the same content is used again */
export const reuseFiles = (files: FreePageFile[], known: ListedFile[]): Promise<FileToStore[]> =>
  mapFew(files, async ({ name, content }) => {
    const hash = await sha256Hex(new Uint8Array(await content.arrayBuffer()));
    const file = { name, type: content.type, hash };
    return reuse(file, known) ?? { ...file, content };
  });
/** The same for files that are stored already, somewhere else: only what isn't used again is read. Null when one is gone. */
export const reuseStoredFiles = async (
  dotYouClient: DotYouClient,
  files: ListedFile[],
  known: ListedFile[]
): Promise<FileToStore[] | null> => {
  const found = await mapFew(files, async (file): Promise<FileToStore | null> => {
    const { name, type, hash } = file;
    const same = reuse(file, known);
    const content = same ? null : await readFile(dotYouClient, file);
    return same ?? (content && { name, type, hash, content });
  });
  return found.every((file) => !!file) ? found : null;
};

/** The server said no, so nothing comes of it any more; without an answer it can still happen */
export const isRefused = (error: unknown): boolean => {
  const status = (error as { response?: { status?: number } } | undefined)?.response?.status;
  return !!status && status < 500;
};

export const textPayload = (key: string, type: string, text: string): PayloadFile => ({
  key,
  payload: new Blob([stringToUint8Array(text)], { type }),
});

export type PageToStore = StoreOptions & {
  document: string;
  files: FileToStore[];
  /** The same for the page and its files */
  groupId?: string;
};
/** Stores the files that aren't there yet, and then the page that lists them */
export const storePage = async (
  dotYouClient: DotYouClient,
  place: typeof SAVED,
  { document, files: toStore, groupId, ...options }: PageToStore
): Promise<{ fileId: string; versionTag: string; files: ListedFile[] }> => {
  const added: string[] = [];
  let isPageSent = false;
  try {
    const files = await mapFew(toStore, async (file): Promise<ListedFile> => {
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
      textPayload(DOCUMENT_KEY, 'text/plain', document),
      textPayload(FILE_LIST_KEY, 'application/json', jsonStringify64(files)),
    ];
    isPageSent = true;
    const stored = { ...options, fileType: place.page, groupId, payloads };
    return { ...(await store(dotYouClient, place, stored)), files };
  } catch (error) {
    // A page whose answer was lost can be there, and need them
    if (!isPageSent || isRefused(error))
      await deleteForGood(dotYouClient, added).catch(() => undefined);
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

// Without its version: a file never changes
const readFile = async (
  dotYouClient: DotYouClient,
  { fileId, type }: ListedFile
): Promise<Blob | null> => {
  const options = { throwOnError: true };
  const read = await getPayloadBytes(
    dotYouClient,
    DRIVE,
    fileId,
    DEFAULT_PAYLOAD_KEY,
    options
  ).catch((error) => {
    // The server has the file, and lost its content
    if (error.response?.status === 410) return null;
    throw error;
  });
  return read && new Blob([read.bytes], { type });
};

/** The page with what is in its files, or null when any of it isn't there; throws when it can't be read */
export const readPage = async (
  dotYouClient: DotYouClient,
  page: HomebaseFile<unknown>
): Promise<FreePage | null> => {
  const stored = await readStoredPage(dotYouClient, page);
  if (!stored) return null;
  const files = await mapFew(stored.files, async (file) => {
    const content = await readFile(dotYouClient, file);
    return content && { name: file.name, content };
  });
  return files.every((file) => !!file) ? { document: stored.document, files } : null;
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
    if (!page.hasMoreRows) return all;
    cursorState = page.cursorState;
  }
};

export const getPublicIds = async (dotYouClient: DotYouClient): Promise<string[]> =>
  (await queryAll(dotYouClient, { fileType: [PUBLIC.page, PUBLIC.file] })).map(
    ({ fileId }) => fileId
  );

const DAY = 24 * 60 * 60 * 1000;
export type SavedFile = { fileId: string; created: number };
/** The files that are there of a saved page, whether it lists them or not */
export const getSavedFiles = async (
  dotYouClient: DotYouClient,
  groupId: string
): Promise<SavedFile[]> =>
  (await queryAll(dotYouClient, { fileType: [SAVED.file], groupId: [groupId] })).map(
    ({ fileId, fileMetadata: { created } }) => ({ fileId, created })
  );

/** What goes of the `stored` files when a page is saved. A new one that no list has can be of another save underway. */
export const formerFiles = (stored: SavedFile[], now: ListedFile[], before: ListedFile[]) => {
  const has = (list: ListedFile[], id: string) => list.some(({ fileId }) => fileId === id);
  return stored
    .filter(({ fileId, created }) => has(before, fileId) || created < Date.now() - DAY)
    .map(({ fileId }) => fileId)
    .filter((fileId) => !has(now, fileId));
};
