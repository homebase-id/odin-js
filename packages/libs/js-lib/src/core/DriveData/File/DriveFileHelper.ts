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
    return { startOffset: 0, updatedChunkStart: undefined, askedLength: 0, rangePath: '' };
  }
  // Its length could come out as 0, which reads to the end
  if (chunkEnd !== undefined && chunkEnd < chunkStart)
    throw new Error(`A range from ${chunkStart} cannot end at ${chunkEnd}`);

  // A block before the start is the IV of the first one read; a start in the first 32 bytes reads from 0
  const updatedChunkStart = Math.max(0, roundToSmallerMultipleOf16(chunkStart - 16));
  const startOffset = chunkStart - updatedChunkStart;
  // A block more than the range needs: an answer shorter than asked for then tells that the payload ended in it
  const askedLength =
    chunkEnd !== undefined ? roundToLargerMultipleOf16(chunkEnd) - updatedChunkStart + 16 : 0;
  return {
    startOffset,
    updatedChunkStart,
    askedLength,
    rangePath: `/${updatedChunkStart}/${askedLength}`,
  };
};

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

/// A client-locked file's payload and thumbnail responses carry no key header: the file key and the payload's IV open them
export const getPayloadKeyHeader = async <H extends PayloadFileHeader>(
  dotYouClient: DotYouClient,
  targetDrive: TargetDrive,
  payloadKey: string,
  response: AxiosResponse<ArrayBuffer>,
  givenHeader: H | undefined,
  fetchHeader: () => Promise<H | null>,
  openKeyHeader?: (header: H) => Promise<KeyHeader>
) => {
  if (
    response.headers.payloadencrypted !== 'True' ||
    response.headers.sharedsecretencryptedheader64
  )
    return undefined;

  const payloadOf = (header: H | null | undefined) =>
    header?.fileMetadata.payloads?.find((payload) => payload.key === payloadKey);
  // A given header without this payload is older than it: fetch the current one
  const header = payloadOf(givenHeader) ? givenHeader : await fetchHeader();
  if (!header?.sharedSecretEncryptedKeyHeader) return undefined;

  const fileKey = openKeyHeader
    ? await openKeyHeader(header)
    : await decryptKeyHeader(dotYouClient, header.sharedSecretEncryptedKeyHeader, targetDrive);
  const iv = payloadOf(header)?.iv;
  return { aesKey: fileKey.aesKey, iv: iv ? toUint8Array(iv) : fileKey.iv };
};
