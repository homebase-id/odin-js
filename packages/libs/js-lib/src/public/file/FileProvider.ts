import { DEFAULT_PAYLOAD_KEY, EmbeddedThumb, PayloadDescriptor } from '../..';
import { DotYouClient } from '../../core/DotYouClient';
import { FileQueryParams } from '../../core/DriveData/Drive/DriveTypes';
import { HomebaseFile } from '../../core/DriveData/File/DriveFileTypes';
import {
  base64ToUint8Array,
  byteArrayToString,
  tryJsonParse,
  uint8ArrayToBase64,
} from '../../helpers/helpers';

export interface ResponseEntry {
  additionalThumbnails?: EmbeddedThumb[];
  header: HomebaseFile;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload: Record<string, any> | undefined;
}

export type QueryParamsSection = {
  name: string;
  queryParams: FileQueryParams;
  resultOptions: {
    includeHeaderContent: boolean;
    payloadKeys: string[];
    excludePreviewThumbnail: boolean;
  };
};

type PublishStaticFileRequest = {
  filename: string;
  config: { crossOriginBehavior: 'default' | 'allowAllOrigins'; contentType: string };
  sections: QueryParamsSection[];
};

type PublishProfileImage = {
  image64: string;
  contentType: string;
};

// type PublishProfileCard = {
//   name: string;
//   givenName?: string;
//   familyName?: string;
//   bio: string;
//   image: string;
//   email: { type: string; email: string }[];
//   links: { type: string; url: string }[];
//   sameAs: { type: string; url: any }[]
// };

const _internalFileCache = new Map<string, Promise<Map<string, ResponseEntry[]>>>();

export const publishFile = async (
  dotYouClient: DotYouClient,
  fileName: string,
  sections: QueryParamsSection[],
  crossOriginBehavior: 'allowAllOrigins' | 'default' = 'default'
) => {
  const httpClient = dotYouClient.createAxiosClient();

  const fileRequest: PublishStaticFileRequest = {
    filename: fileName,
    config: {
      crossOriginBehavior: crossOriginBehavior,
      contentType: 'string',
    },
    sections: sections,
  };

  return await httpClient.post('/optimization/cdn/publish', fileRequest);
};

export const publishProfileCardFile = async (
  dotYouClient: DotYouClient,
  profileCard: {
    image: `https://${string}/pub/image`;
    givenName: string | undefined;
    familyName: string | undefined;
    status: string | undefined;
    name: string;
    bio: string;
    bioSummary: string | undefined;
    links: { type: string; url: string | undefined }[];
    email: { type: string; email: string | undefined }[];
    sameAs: { type: string; url: string | undefined }[]
  }
) => {
  const httpClient = dotYouClient.createAxiosClient();

  return await httpClient.post('/optimization/cdn/profile-card', {
    profileCardJson: JSON.stringify(profileCard),
  });
};

export const publishProfileImageFile = async (
  dotYouClient: DotYouClient,
  imageBuffer: Uint8Array,
  contentType: string
) => {
  const httpClient = dotYouClient.createAxiosClient();

  const fileRequest: PublishProfileImage = {
    image64: uint8ArrayToBase64(imageBuffer),
    contentType: contentType,
  };

  return await httpClient.post('/optimization/cdn/profile-image', fileRequest);
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toFile = async (dataSlices: any[]) =>
  new Map(
    await Promise.all(
      dataSlices.map(
        async (dataSlice): Promise<[string, ResponseEntry[]]> => [
          dataSlice.name,
          await Promise.all(dataSlice?.files.map(convertFileToResponseEntry)),
        ]
      )
    )
  );

/** Takes a file that came another way, in the shape it is published in; GetFile then doesn't ask for it */
export const SetFile = (dotYouClient: DotYouClient, fileName: string, dataSlices: unknown[]) => {
  const file = toFile(dataSlices);
  _internalFileCache.set(`${dotYouClient.getRoot()}+${fileName}`, file);
  return file;
};

export const GetFile = async (
  dotYouClient: DotYouClient,
  fileName: string
): Promise<Map<string, ResponseEntry[]>> => {
  try {
    if (_internalFileCache.has(`${dotYouClient.getRoot()}+${fileName}`)) {
      return (await _internalFileCache.get(`${dotYouClient.getRoot()}+${fileName}`)) ?? new Map();
    }

    const httpClient = dotYouClient.createAxiosClient({ overrideEncryption: true });

    const fetchResponseMap = async (fileName: string) => {
      const response = await httpClient({
        url: `/cdn/${fileName}`,
        baseURL: dotYouClient.getRoot(),
        withCredentials: false,
        // Force headers to have the same as the preload manual fetch, and to allow a cached resource
        //headers: { accept: '*/*', 'cache-control': 'max-age=20' },
      });

      return toFile(response.data);
    };

    const promise = fetchResponseMap(fileName);
    _internalFileCache.set(`${dotYouClient.getRoot()}+${fileName}`, promise);

    return await promise;
  } catch {
    console.warn(`Fetching file with name ${fileName} failed`);
    return new Map();
  }
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const convertFileToResponseEntry = async (file: any) => {
  let parsedObj = undefined;

  try {
    if (
      file.header.fileMetadata.payloads.filter(
        (payload: PayloadDescriptor) => payload.contentType === 'application/json'
      ).length === 0 &&
      file.header.fileMetadata.appData.content.length !== 0
    ) {
      parsedObj = tryJsonParse(file.header.fileMetadata.appData.content);
    } else if (file.payloads.length) {
      const matchingPayload = file.payloads.find(
        (payload: PayloadDescriptor) =>
          payload.contentType === 'application/json' && payload.key === DEFAULT_PAYLOAD_KEY
      );

      const bytes = base64ToUint8Array(matchingPayload.data);
      const json = byteArrayToString(bytes);

      parsedObj = tryJsonParse(json);
    }
  } catch (ex) {
    console.warn(ex);
  }

  delete file.payloads;

  return {
    ...file,
    payload: parsedObj,
  };
};
