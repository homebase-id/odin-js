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
const serving = async (plain = text) => {
  const dotYouClient = new DotYouClient({
    api: ApiType.App,
    hostIdentity: 'frodo.dotyou.cloud',
    sharedSecret: getRandom16ByteArray(),
  });
  const keyHeader = { iv: getRandom16ByteArray(), aesKey: getRandom16ByteArray() };
  const cipher = await cbcEncrypt(stringToUint8Array(plain), keyHeader.iv, keyHeader.aesKey);
  const encrypted = await encryptKeyHeader(dotYouClient, keyHeader, getRandom16ByteArray());
  const header64 = uint8ArrayToBase64(
    mergeByteArrays([encrypted.iv, encrypted.encryptedAesKey, new Uint8Array(4)])
  );
  const get = async (url: string) => {
    const [, start, length] = url.match(/\/payload\/[^/]+\/(\d+)\/(\d+)/) ?? [];
    expect(start, url).toBeDefined();
    return {
      data: cipher.slice(+start, +length ? +start + +length : undefined).buffer,
      headers: { payloadencrypted: 'True', sharedsecretencryptedheader64: header64 },
    };
  };
  vi.spyOn(dotYouClient, 'createAxiosClient').mockReturnValue({ get } as unknown as ReturnType<
    DotYouClient['createAxiosClient']
  >);
  return dotYouClient;
};

test('a range read decrypts to exactly the bytes asked for, wherever it starts', async () => {
  const dotYouClient = await serving();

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

test('a range read that reaches the end of the payload stops where its content does', async () => {
  // The second fills its last block, so its padding is a block of its own
  for (const plain of [text, text.slice(0, 80)]) {
    const dotYouClient = await serving(plain);
    const storedLength = plain.length + 16 - (plain.length % 16);

    for (const chunkStart of [0, 20, 40, 64, plain.length - 1, plain.length, storedLength]) {
      for (const chunkEnd of [plain.length, storedLength, storedLength + 100, undefined]) {
        if (chunkEnd !== undefined && chunkEnd < chunkStart) continue;
        const expected = plain.slice(chunkStart);
        const options = { chunkStart, chunkEnd, decrypt: true };
        const asked = `${plain.length} bytes, from ${chunkStart} to ${chunkEnd}`;

        const byId = await getPayloadBytes(dotYouClient, drive, 'file-id', 'pay_key', options);
        expect(byteArrayToString(byId!.bytes), `by id: ${asked}`).toBe(expected);

        const byUid = await getPayloadBytesByUniqueId(
          dotYouClient,
          drive,
          'uid',
          'pay_key',
          options
        );
        expect(byteArrayToString(byUid!.bytes), `by unique id: ${asked}`).toBe(expected);
      }
    }
  }
});
