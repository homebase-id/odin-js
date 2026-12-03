import { expect, test, vi } from 'vitest';
import { ApiType, DotYouClient } from '../DotYouClient';
import { cbcEncrypt } from '../../helpers/AesEncrypt';
import {
  byteArrayToString,
  getRandom16ByteArray,
  mergeByteArrays,
  stringToUint8Array,
  uint8ArrayToBase64,
} from '../../helpers/DataUtil';
import { getPayloadBytes } from './File/DriveFileProvider';
import { getPayloadBytesByUniqueId } from './File/DriveFileByUniqueIdProvider';
import { encryptKeyHeader } from './SecurityHelpers';

const drive = {
  alias: 'e8475dc46cb4b6651c2d0dbd0f3aad5f',
  type: '8f448716e34cedf9014145e043ca6612',
};
const text =
  'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-a-payload-of-several-blocks';

/** A client whose ranged payload route answers as the identity server does */
const serving = async () => {
  const dotYouClient = new DotYouClient({
    api: ApiType.App,
    hostIdentity: 'frodo.dotyou.cloud',
    sharedSecret: getRandom16ByteArray(),
  });
  const keyHeader = { iv: getRandom16ByteArray(), aesKey: getRandom16ByteArray() };
  const cipher = await cbcEncrypt(stringToUint8Array(text), keyHeader.iv, keyHeader.aesKey);
  const encrypted = await encryptKeyHeader(dotYouClient, keyHeader, getRandom16ByteArray());
  const header64 = uint8ArrayToBase64(
    mergeByteArrays([encrypted.iv, encrypted.encryptedAesKey, new Uint8Array(4)])
  );
  const get = async (url: string) => {
    const [, start, length] = url.match(/\/payload\/[^/]+\/(\d+)\/(\d+)/) ?? [];
    expect(start, url).toBeDefined();
    return {
      // A length of 0 is to the end, and a range past the end stops there
      data: cipher.slice(+start, +length ? +start + +length : undefined).buffer,
      headers: { payloadencrypted: 'True', sharedsecretencryptedheader64: header64 },
    };
  };
  vi.spyOn(dotYouClient, 'createAxiosClient').mockReturnValue({ get } as unknown as ReturnType<
    DotYouClient['createAxiosClient']
  >);
  return { dotYouClient, storedSize: cipher.length };
};

test('a range read decrypts to exactly the bytes asked for, wherever it starts', async () => {
  const { dotYouClient } = await serving();

  for (const chunkStart of [0, 1, 15, 16, 20, 31, 32, 40, 47]) {
    const chunkEnd = chunkStart + 20;
    const expected = text.slice(chunkStart, chunkEnd);
    const options = { chunkStart, chunkEnd, decrypt: true };

    const byId = await getPayloadBytes(dotYouClient, drive, 'file-id', 'pay_key', options);
    expect(byteArrayToString(byId!.bytes), `by id from ${chunkStart}`).toBe(expected);

    const byUid = await getPayloadBytesByUniqueId(dotYouClient, drive, 'uid', 'pay_key', options);
    expect(byteArrayToString(byUid!.bytes), `by unique id from ${chunkStart}`).toBe(expected);
  }
});

test("a range to the payload's end leaves out the payload's padding", async () => {
  const { dotYouClient, storedSize } = await serving();
  const header = {
    fileMetadata: { payloads: [{ key: 'pay_key', bytesWritten: storedSize }] },
    sharedSecretEncryptedKeyHeader: undefined,
  } as never;

  for (const chunkStart of [0, 5, 20, 40, 80]) {
    const expected = text.slice(chunkStart);
    const read = async (chunkEnd: number | undefined, withHeader = false) =>
      byteArrayToString(
        (await getPayloadBytes(dotYouClient, drive, 'file-id', 'pay_key', {
          chunkStart,
          chunkEnd,
          decrypt: true,
          header: withHeader ? header : undefined,
        }))!.bytes
      );

    expect(await read(undefined), `open-ended from ${chunkStart}`).toBe(expected);
    expect(await read(1000), `past the end from ${chunkStart}`).toBe(expected);
    // Up to the stored size exactly: only the header's size says it is the end
    expect(await read(storedSize, true), `to the stored size from ${chunkStart}`).toBe(expected);

    const byUid = await getPayloadBytesByUniqueId(dotYouClient, drive, 'uid', 'pay_key', {
      chunkStart,
      decrypt: true,
    });
    expect(byteArrayToString(byUid!.bytes), `by unique id from ${chunkStart}`).toBe(expected);
  }
});

test('a range starting at the stored end reads empty', async () => {
  const { dotYouClient, storedSize } = await serving();
  const read = await getPayloadBytes(dotYouClient, drive, 'file-id', 'pay_key', {
    chunkStart: storedSize,
    decrypt: true,
  });
  expect(read?.bytes).toEqual(new Uint8Array(0));
});
