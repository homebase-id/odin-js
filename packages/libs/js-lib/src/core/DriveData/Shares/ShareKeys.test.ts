import { afterEach, expect, test, vi } from 'vitest';
import { base64ToUint8Array, uint8ArrayToBase64 } from '../../../helpers/DataUtil';
import { sealKeyId } from '../../../auth/providers/ZeroKnowledgeKeys';
import {
  lockCircleKey,
  lockFileKey,
  lockFileKeyByGlobalTransitId,
  openCircleKey,
  openFileKey,
  sealCircleKey,
  unsealCircleKey,
} from './ShareKeys';

// Fixed values for Private Share's three key blobs. The same values are in odin-core
// (tests/apps/Odin.Hosting.Tests.V2/ZeroKnowledge/SelectiveShareKeyVectorTests.cs); change both or neither. The sealed one
// was made there with a throwaway key, so it is checked by opening it. The write-only key pair is
// ClientLockedKeyHeaderVectorTests', as in SecurityHelpers.test.ts.
const circleKey = base64ToUint8Array('MDEyMzQ1Njc4OTo7PD0+Pw==');
const fileKey = base64ToUint8Array('ICEiIyQlJicoKSorLC0uLw==');
const appZkK = base64ToUint8Array('QEFCQ0RFRkdISUpLTE1OTw==');
const fileKeyNonce = base64ToUint8Array('UFFSU1RVVldYWVpb');
const appKeyNonce = base64ToUint8Array('YGFiY2RlZmdoaWpr');
const driveId = '11111111-2222-3333-4444-555555555555';
const fileId = '66666666-7777-8888-9999-aaaaaaaaaaaa';
const globalTransitId = '12345678-9abc-def0-1234-56789abcdef0';
const circleId = 'bbbbbbbb-cccc-dddd-eeee-ffffffffffff';
const member = 'Sam.DotYou.Cloud';

const lockedFileKey = 'AlBRUlNUVVZXWFlaWyNALFXaUVoKLLDbDk0g5bIydyRsCSpKQjTVXgru8mq5';
const lockedFileKeyByGlobalTransitId =
  'A1BRUlNUVVZXWFlaWyNALFXaUVoKLLDbDk0g5bID6/ZsXceCKma5R4GJLiTG';
const appKeyLockedShareKey = 'AmBhYmNkZWZnaGlqa8AlHXzCApsgaEfKX1KFpSBA7DLsgycVGxPm/K9OaD6A';
const sealedShareKey =
  'AhRSmXQE7NVFE2N+zrbujRavkL1z/E4GHalzavkps48544kxb1C5vlxaQZbfnbT2N+RRSjZob4zGxLf4jftVPwAgZq3c692FaLeGasq2pZGKZ1iIyxpJ7Fbilv77slwQlOIeKC7Rag3IKHq3cJUyfbDKapD3G1IWdxUh0JkipMakO1Wy1Um0cvyaU9IBa5FBFpM=';

const writeOnlyPrivateKey = base64ToUint8Array(
  'MIG2AgEAMBAGByqGSM49AgEGBSuBBAAiBIGeMIGbAgEBBDCZAel29rv0BgBwa7LGp4+tmSi5g4LlRzkW9/ZLQNgeVdrB44imUOGeaKmn1eiPZsShZANiAATKPHfd0ojszgjchR06XVN2p/iaosbJedgQGD86jcH39CM7EjWiXa6wVTW3cWGdDXwWQYx4NHDg8lIWULARJhvn02W1/eoTtDkhdpQrY6KmVbxpY/ehNZlDlhlh3MntF40='
);
const writeOnlyPublicKeyJwk =
  '{"kty":"EC","crv":"P-384","x":"yjx33dKI7M4I3IUdOl1Tdqf4mqLGyXnYEBg_Oo3B9_QjOxI1ol2usFU1t3FhnQ18","y":"FkGMeDRw4PJSFlCwESYb59Nltf3qE7Q5IXaUK2OiplW8aWP3oTWZQ5YZYdzJ7ReN"}';

/** The next random nonce is `nonce`, as the vector was made with it */
const withNonce = (nonce: Uint8Array) =>
  vi
    .spyOn(crypto, 'getRandomValues')
    .mockImplementationOnce(<T extends ArrayBufferView | null>(array: T) => {
      (array as unknown as Uint8Array).set(nonce);
      return array;
    });

afterEach(() => vi.restoreAllMocks());

test("a locked file key is the file key under the circle key, bound to its row by .NET's little-endian Guid bytes", async () => {
  withNonce(fileKeyNonce);
  expect(await lockFileKey(circleKey, fileKey, driveId, fileId, circleId)).toBe(lockedFileKey);

  const open = (id: string) =>
    openFileKey(circleKey, lockedFileKey, driveId, id, undefined, circleId);
  expect(uint8ArrayToBase64(await open(fileId))).toBe(uint8ArrayToBase64(fileKey));
  // A drive alias comes without dashes
  expect(
    uint8ArrayToBase64(
      await openFileKey(
        circleKey,
        lockedFileKey,
        driveId.replace(/-/g, ''),
        fileId,
        undefined,
        circleId
      )
    )
  ).toBe(uint8ArrayToBase64(fileKey));
  await expect(open('66666666-7777-8888-9999-aaaaaaaaaaab')).rejects.toThrow();
});

test("a format 3 locked file key is bound to the file's global transit id", async () => {
  withNonce(fileKeyNonce);
  expect(
    await lockFileKeyByGlobalTransitId(circleKey, fileKey, driveId, globalTransitId, circleId)
  ).toBe(lockedFileKeyByGlobalTransitId);

  expect(
    uint8ArrayToBase64(
      await openFileKey(
        circleKey,
        lockedFileKeyByGlobalTransitId,
        driveId,
        fileId,
        globalTransitId,
        circleId
      )
    )
  ).toBe(uint8ArrayToBase64(fileKey));
  await expect(
    openFileKey(
      circleKey,
      lockedFileKeyByGlobalTransitId,
      driveId,
      globalTransitId,
      fileId,
      circleId
    )
  ).rejects.toThrow();
  await expect(
    openFileKey(circleKey, lockedFileKeyByGlobalTransitId, driveId, fileId, undefined, circleId)
  ).rejects.toThrow(/format 3/);
});

test("a circle's key locked with the app's key", async () => {
  withNonce(appKeyNonce);
  expect(await lockCircleKey(appZkK, circleKey, circleId)).toBe(appKeyLockedShareKey);
  expect(uint8ArrayToBase64(await openCircleKey(appZkK, appKeyLockedShareKey, circleId))).toBe(
    uint8ArrayToBase64(circleKey)
  );
});

test("a member's sealed copy opens with their drive's write-only key, for that circle and member only", async () => {
  const sealed = base64ToUint8Array(sealedShareKey);
  expect(sealed[0]).toBe(2);
  expect(new DataView(sealed.buffer).getUint32(1, false)).toBe(
    await sealKeyId(writeOnlyPublicKeyJwk)
  );

  const unseal = (value: string, who: string) =>
    unsealCircleKey(value, writeOnlyPrivateKey, circleId, who);
  expect(uint8ArrayToBase64(await unseal(sealedShareKey, member))).toBe(
    uint8ArrayToBase64(circleKey)
  );
  await expect(unseal(sealedShareKey, 'pippin.dotyou.cloud')).rejects.toThrow();

  // What this client seals opens the same way, the member lowercased
  const made = await sealCircleKey(circleKey, writeOnlyPublicKeyJwk, circleId, member);
  expect(base64ToUint8Array(made).length).toBe(146);
  expect(uint8ArrayToBase64(await unseal(made, 'sam.dotyou.cloud'))).toBe(
    uint8ArrayToBase64(circleKey)
  );
});
