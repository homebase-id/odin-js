import { AxiosResponse } from 'axios';
import {
  byteArrayToString,
  toUint8Array,
  roundToLargerMultipleOf16,
  roundToSmallerMultipleOf16,
  tryJsonParse,
  stringifyToQueryParams,
} from '../../../helpers/DataUtil';
import { DotYouClient } from '../../DotYouClient';
import {
  TargetDrive,
  SystemFileType,
  ContentType,
  EncryptedKeyHeader,
  KeyHeader,
  PayloadDescriptor,
} from './DriveFileTypes';
import { decryptKeyHeader } from '../SecurityHelpers';

/// Helper methods:
export const getCacheKey = (targetDrive: TargetDrive, id: string, decrypt: boolean) =>
  `${targetDrive.alias}-${targetDrive.type}+${id}+${decrypt}`;

/// `noSharedSecret`: payload and thumb reads take their query in the clear and answer raw bytes
export const getAxiosClientV2 = (
  dotYouClient: DotYouClient,
  systemFileType?: SystemFileType,
  options?: { noSharedSecret?: boolean }
) =>
  dotYouClient.createAxiosClient({
    systemFileType,
    overrideEncryption: options?.noSharedSecret,
  });

export const parseBytesToObject = <T>(
  data: {
    bytes: Uint8Array;
    contentType: ContentType;
  } | null
) => {
  if (!data) return null;
  const json = byteArrayToString(new Uint8Array(data.bytes));
  return tryJsonParse<T>(json);
};

/// The start is 16-byte aligned so an encrypted chunk can be decrypted with an offset; a length of 0 means to the end
export const getRangePath = (chunkStart?: number, chunkEnd?: number) => {
  if (chunkStart === undefined) {
    return { startOffset: 0, updatedChunkStart: undefined, length: 0, rangePath: '' };
  }

  // A block before the start is the IV of the first one read; a start in the first 32 bytes reads from 0
  const updatedChunkStart = Math.max(0, roundToSmallerMultipleOf16(chunkStart - 16));
  const startOffset = chunkStart - updatedChunkStart;
  // End of range is inclusive, so we need to subtract 1
  const updatedChunkEnd =
    chunkEnd !== undefined ? roundToLargerMultipleOf16(chunkEnd) - 1 : undefined;
  const length = updatedChunkEnd !== undefined ? updatedChunkEnd - updatedChunkStart + 1 : 0;
  return { startOffset, updatedChunkStart, length, rangePath: `/${updatedChunkStart}/${length}` };
};

/// Whether a range read got the payload's last block: to the end, short of what was asked, or up to the stored size
export const rangeReachesEnd = (
  response: AxiosResponse<ArrayBuffer>,
  updatedChunkStart: number,
  length: number,
  payloadSize: number | undefined
) =>
  !length ||
  response.data.byteLength < length ||
  (payloadSize !== undefined && updatedChunkStart + response.data.byteLength === payloadSize);

/// A query string for a V2 payload or thumb read, which carries it unencrypted; undefined values are left out
export const toV2QueryString = (params: Record<string, string | number | boolean | undefined>) => {
  const queryString = stringifyToQueryParams(params);
  return queryString ? '?' + queryString : '';
};

/// A file header the caller already holds, so a client-locked payload read needn't fetch it again
export interface PayloadFileHeader {
  fileMetadata: { payloads?: PayloadDescriptor[] };
  sharedSecretEncryptedKeyHeader: EncryptedKeyHeader | undefined;
}

/// The payload's stored size, from a header that has it; and for a client-locked file, whose payload and thumbnail
/// responses carry no key header, the file key under the payload's IV
export const getPayloadKey = async (
  dotYouClient: DotYouClient,
  targetDrive: TargetDrive,
  payloadKey: string,
  response: AxiosResponse<ArrayBuffer>,
  givenHeader: PayloadFileHeader | undefined,
  fetchHeader: () => Promise<PayloadFileHeader | null>
): Promise<{ keyHeader?: KeyHeader; payloadSize?: number }> => {
  const payloadOf = (header: PayloadFileHeader | null | undefined) =>
    header?.fileMetadata.payloads?.find((payload) => payload.key === payloadKey);
  if (
    response.headers.payloadencrypted !== 'True' ||
    response.headers.sharedsecretencryptedheader64
  )
    return { payloadSize: payloadOf(givenHeader)?.bytesWritten };

  // A given header without this payload is older than it: fetch the current one
  const header = payloadOf(givenHeader) ? givenHeader : await fetchHeader();
  const payload = payloadOf(header);
  if (!header?.sharedSecretEncryptedKeyHeader) return {};

  const fileKey = await decryptKeyHeader(
    dotYouClient,
    header.sharedSecretEncryptedKeyHeader,
    targetDrive
  );
  return {
    keyHeader: { aesKey: fileKey.aesKey, iv: payload?.iv ? toUint8Array(payload.iv) : fileKey.iv },
    payloadSize: payload?.bytesWritten,
  };
};
