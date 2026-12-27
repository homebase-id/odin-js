import { KeyHeader, PayloadFile, PayloadHash } from '../File/DriveFileTypes';
import { UploadFileMetadata } from './DriveUploadTypes';
import { buildManifest, buildUpdateManifest, encryptMetaData } from './UploadHelpers';
import { jsonStringify64 } from '../../../helpers/DataUtil';
import { test, expect } from 'vitest';

test('Encrypt metadata should encrypt the content', async () => {
  const metadata: UploadFileMetadata = {
    appData: {
      content: `{hello:'world'}`,
    },
    allowDistribution: false,
    isEncrypted: false,
  };

  const keyHeader: KeyHeader = {
    iv: new Uint8Array(Array(16).fill(0)),
    aesKey: new Uint8Array(Array(16).fill(0)),
  };

  const encryptedMetadata = await encryptMetaData(metadata, keyHeader);
  expect(encryptedMetadata.appData.content).not.toEqual(metadata.appData.content);
  expect(encryptedMetadata.appData.content).toEqual('/RjhEghL36WE9NC1r/JZcw==');
});

test('Encrypt metadata should not encrypt the content if keyHeader is not provided', async () => {
  const metadata: UploadFileMetadata = {
    appData: {
      content: `{hello:'world'}`,
    },
    allowDistribution: false,
    isEncrypted: false,
  };

  const unencryptedMetadata = await encryptMetaData(metadata, undefined);
  expect(unencryptedMetadata).toEqual(metadata);
});

const hash: PayloadHash = {
  algorithm: 'blake3',
  storedHash: new Uint8Array(32).fill(1),
  contentHash: new Uint8Array(48).fill(2),
};
const sentPayload = (payload: Partial<PayloadFile>, build: typeof buildManifest) =>
  JSON.parse(
    jsonStringify64(
      build([{ key: 'document', payload: new Blob(['x']), ...payload } as PayloadFile], undefined)
    )
  ).PayloadDescriptors[0];
const builders = [
  ['an upload', buildManifest],
  ['an update', (payloads, thumbnails) => buildUpdateManifest(payloads, undefined, thumbnails)],
] as [string, typeof buildManifest][];

test.each(builders)('%s sends the hash a payload carries', (_, build) => {
  expect(sentPayload({ hash }, build).hash).toEqual({
    algorithm: 'blake3',
    storedHash: 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=',
    contentHash: 'AgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIC',
  });
});

test.each(builders)('%s sends no hash member for a payload without one', (_, build) => {
  expect(sentPayload({}, build)).not.toHaveProperty('hash');
});
