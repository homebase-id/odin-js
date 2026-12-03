import { expect, test } from 'vitest';
import { AxiosResponse } from 'axios';
import { ApiType, DotYouClient } from '../DotYouClient';
import { cbcEncrypt } from '../../helpers/AesEncrypt';
import {
  byteArrayToString,
  getRandom16ByteArray,
  mergeByteArrays,
  stringToUint8Array,
  uint8ArrayToBase64,
} from '../../helpers/DataUtil';
import { getRangePath } from './File/DriveFileHelper';
import { decryptChunkedBytesResponse, encryptKeyHeader } from './SecurityHelpers';

const dotYouClient = new DotYouClient({
  api: ApiType.App,
  hostIdentity: 'frodo.dotyou.cloud',
  sharedSecret: getRandom16ByteArray(),
});

test('a range read decrypts to exactly the bytes asked for, wherever it starts', async () => {
  const text =
    'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-a-payload-of-several-blocks';
  const keyHeader = { iv: getRandom16ByteArray(), aesKey: getRandom16ByteArray() };
  const cipher = await cbcEncrypt(stringToUint8Array(text), keyHeader.iv, keyHeader.aesKey);
  const encryptedKeyHeader = await encryptKeyHeader(
    dotYouClient,
    keyHeader,
    getRandom16ByteArray()
  );
  const header64 = uint8ArrayToBase64(
    mergeByteArrays([encryptedKeyHeader.iv, encryptedKeyHeader.encryptedAesKey, new Uint8Array(4)])
  );

  for (const chunkStart of [0, 1, 15, 16, 20, 31, 32, 40, 47]) {
    const chunkEnd = chunkStart + 20;
    const { startOffset, updatedChunkStart, rangePath } = getRangePath(chunkStart, chunkEnd);
    const length = +rangePath.split('/')[2];
    // The server's answer for the ranged route
    const response = {
      data: cipher.slice(updatedChunkStart, updatedChunkStart! + length).buffer,
      headers: { payloadencrypted: 'True', sharedsecretencryptedheader64: header64 },
    } as unknown as AxiosResponse<ArrayBuffer>;

    const bytes = await decryptChunkedBytesResponse(
      dotYouClient,
      response,
      startOffset,
      updatedChunkStart!
    );
    expect(byteArrayToString(bytes.slice(0, chunkEnd - chunkStart)), `from ${chunkStart}`).toBe(
      text.slice(chunkStart, chunkEnd)
    );
  }
});
