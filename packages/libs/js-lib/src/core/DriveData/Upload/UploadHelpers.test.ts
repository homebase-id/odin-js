import { KeyHeader, PayloadFile, PayloadHash } from '../File/DriveFileTypes';
import { UploadFileMetadata } from './DriveUploadTypes';
import {
  buildFormData,
  buildManifest,
  buildUpdateManifest,
  encryptMetaData,
} from './UploadHelpers';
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
const payload = { key: 'document', payload: new Blob(['x']) };
const sent = (manifest: object) => JSON.parse(jsonStringify64(manifest)).PayloadDescriptors[0];
const builders: [string, (payload: PayloadFile) => object][] = [
  ['an upload', (payload) => buildManifest([payload], undefined)],
  ['an update', (payload) => buildUpdateManifest([payload], undefined, undefined)],
];

test.each(builders)('%s sends the hash a payload carries', (_, build) => {
  expect(sent(build({ ...payload, hash })).hash).toEqual({
    algorithm: 'blake3',
    storedHash: 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=',
    contentHash: 'AgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIC',
  });
});

test.each(builders)('%s sends no hash member for a payload without one', (_, build) => {
  expect(sent(build(payload))).not.toHaveProperty('hash');
});

const keyHeader: KeyHeader = { iv: new Uint8Array(16), aesKey: new Uint8Array(16) };
const formDataFor = (payload: PayloadFile, keyHeader: KeyHeader | undefined) =>
  buildFormData({ storageOptions: null }, undefined, [payload], undefined, keyHeader, {});

test('A payload with a hash is refused when js-lib would encrypt it', async () => {
  await expect(formDataFor({ ...payload, hash }, keyHeader)).rejects.toThrow('skipEncryption');
});

test('A payload with a hash goes out as handed in when the caller encrypted it or nothing is encrypted', async () => {
  const encryptedByCaller = { ...payload, hash, skipEncryption: true as const, iv: keyHeader.iv };
  expect((await formDataFor(encryptedByCaller, keyHeader)).get('payload')).toHaveProperty(
    'size',
    1
  );
  expect((await formDataFor({ ...payload, hash }, undefined)).get('payload')).toHaveProperty(
    'size',
    1
  );
});
