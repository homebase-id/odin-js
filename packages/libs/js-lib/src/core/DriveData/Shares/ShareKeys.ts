import {
  base64ToUint8Array,
  getRandom16ByteArray,
  mergeByteArrays,
  stringToUint8Array,
  toUint8Array,
  uint8ArrayToBase64,
} from '../../../helpers/DataUtil';
import {
  guidToDotNetBytes,
  zkLock,
  zkOpen,
  zkSeal,
  zkUnseal,
} from '../../../auth/providers/ZeroKnowledgeKeys';

// Ids are .NET Guid bytes, as odin-core's AADs bind them; a drive's id is its alias

const FORMAT = 2;
const FORMAT_BY_GLOBAL_TRANSIT_ID = 3;
const LOCKED_LENGTH = 1 + 12 + 16 + 16;

const lock = async (key: Uint8Array, plaintext: Uint8Array, aad: Uint8Array, format = FORMAT) =>
  uint8ArrayToBase64(
    mergeByteArrays([
      new Uint8Array([format]),
      base64ToUint8Array(await zkLock(plaintext, key, aad)),
    ])
  );

const open = (key: Uint8Array, locked: string | Uint8Array, aad: Uint8Array, format = FORMAT) => {
  const bytes = toUint8Array(locked);
  if (bytes.length !== LOCKED_LENGTH || bytes[0] !== format)
    throw new Error(`Not a format ${format} locked key`);
  return zkOpen(uint8ArrayToBase64(bytes.slice(1)), key, aad);
};

const fileKeyAad = (driveId: string, fileId: string, circleId: string) =>
  mergeByteArrays([driveId, fileId, circleId].map(guidToDotNetBytes));

const sealedAad = (circleId: string, member: string) =>
  mergeByteArrays([guidToDotNetBytes(circleId), stringToUint8Array(member.toLowerCase())]);

export const newCircleKey = () => getRandom16ByteArray();

export const lockFileKey = (
  circleKey: Uint8Array,
  fileKey: Uint8Array,
  driveId: string,
  fileId: string,
  circleId: string
) => lock(circleKey, fileKey, fileKeyAad(driveId, fileId, circleId));

/** For a new file, which has no file id yet */
export const lockFileKeyByGlobalTransitId = (
  circleKey: Uint8Array,
  fileKey: Uint8Array,
  driveId: string,
  globalTransitId: string,
  circleId: string
) =>
  lock(
    circleKey,
    fileKey,
    fileKeyAad(driveId, globalTransitId, circleId),
    FORMAT_BY_GLOBAL_TRANSIT_ID
  );

export const openFileKey = async (
  circleKey: Uint8Array,
  locked: string | Uint8Array,
  driveId: string,
  fileId: string | undefined,
  globalTransitId: string | undefined,
  circleId: string
) => {
  const format =
    toUint8Array(locked)[0] === FORMAT_BY_GLOBAL_TRANSIT_ID ? FORMAT_BY_GLOBAL_TRANSIT_ID : FORMAT;
  const id = format === FORMAT ? fileId : globalTransitId;
  if (!id)
    throw new Error(`A format ${format} locked key, read without the file id it is bound to`);
  return open(circleKey, locked, fileKeyAad(driveId, id, circleId), format);
};

export const lockCircleKey = (appKey: Uint8Array, circleKey: Uint8Array, circleId: string) =>
  lock(appKey, circleKey, guidToDotNetBytes(circleId));

export const openCircleKey = (appKey: Uint8Array, locked: string, circleId: string) =>
  open(appKey, locked, guidToDotNetBytes(circleId));

export const sealCircleKey = (
  circleKey: Uint8Array,
  memberPublicKeyJwk: string,
  circleId: string,
  member: string
) => zkSeal(circleKey, memberPublicKeyJwk, sealedAad(circleId, member));

export const unsealCircleKey = (
  sealed: string,
  privateKeyPkcs8: Uint8Array,
  circleId: string,
  member: string
) => zkUnseal(sealed, privateKeyPkcs8, sealedAad(circleId, member));
