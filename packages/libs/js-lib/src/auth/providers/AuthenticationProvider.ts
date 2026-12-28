import { ApiType, DotYouClient } from '../../core/DotYouClient';
import { DrivePermissionType, DriveSharingModel } from '../../core/DriveData/Drive/DriveTypes';
import { TargetDrive } from '../../core/DriveData/File/DriveFileTypes';
import { cbcDecrypt, gcmDecrypt } from '../../helpers/AesEncrypt';
import { base64ToUint8Array, stringToUint8Array, uint8ArrayToBase64 } from '../../helpers/DataUtil';
import {
  AUTO_CONNECTIONS_CIRCLE_ID,
  CONFIRMED_CONNECTIONS_CIRCLE_ID,
} from '../../network/circle/CircleProvider';
import { getBrowser, getOperatingSystem } from '../helpers/browserInfo';
import { CircleGrantOn } from '../../network/circle/CircleDataTypes';
import { exportEccPublicKey, getEccSharedSecret, importRemotePublicEccKey } from './EccKeyProvider';
import { zkUnseal } from './ZeroKnowledgeKeys';

/**
 * Which cipher the identity server seals the token response with. `aes-gcm` is what this library
 * asks for; `aes-cbc`, or asking nothing, is the padded, unauthenticated bytes clients got before
 * the choice existed, and what an older identity server still sends.
 */
export type YouAuthCipher = 'aes-cbc' | 'aes-gcm';

/** Where a browser goes to authorize an app or a sign-in on an identity. */
export const YOUAUTH_AUTHORIZE_PATH = '/api/v2/youauth/authorize';

export interface YouAuthorizationParams {
  client_id: string;
  client_type: 'domain' | 'app';
  client_info: string;
  public_key: string;
  permission_request: string;
  state: string;
  redirect_uri: string;
  cipher?: YouAuthCipher;
  /** `1` asks for the app's zero-knowledge key in the token response. */
  zk_app_key?: '1';
}

export interface AppAuthorizationParams {
  n: string;
  appId: string;
  /**
   * appSlug -- the app half of `/apps/{appSlug}/drives/{driveSlug}`. Required: an app names itself,
   * the server does not guess. It is immutable once written and registration is first-come, so a
   * derived slug would be a permanent address nobody chose.
   */
  as: string;
  fn: string;
  p: string | undefined;
  cp: string | undefined;
  d: string | undefined;
  cd: string | undefined;
  c: string | undefined;
  /**
   * Circles the app declares, as a JSON list of {@link AppCircleAuthorizationParams}. Optional: an app
   * that declares none sends no `ac` at all. See {@link AppCircleRequest}.
   */
  ac?: string;
  return: string;
  o?: string;
}

/** One declared circle on the wire (`ac`). Short keys, like the drives in `d`, to keep the URL small. */
export interface AppCircleAuthorizationParams {
  /** slug -- required; how a later `circles/create` from the app finds this circle. */
  s: string;
  n: string;
  d?: string;
  e?: string;
  /** drive grants: alias, type and the summed permission. */
  g?: { a: string; t: string; p: number }[];
  /** permission keys */
  k?: number[];
  /** how members join; absent is by hand */
  o?: CircleGrantOn;
  /** the circle's id, kept on a reinstall; absent lets the server make one */
  i?: string;
}

/**
 * A circle the app asks to have created when it is installed, owned by the app (odin-core #1939).
 * The owner sees it, and what it grants, on the install screen.
 *
 * It may grant only what the app itself is being granted: drives in `drives` (and on a drive the app
 * does not own, only Read) and keys in `permissionKeys`. The server refuses the whole install
 * otherwise. Only the first install shows the install screen, so an app that needs the circle on
 * every device still calls `circles/create` with the same slug, which finds this one.
 */
export interface AppCircleRequest {
  /** The circle's address within the app; a valid slug (see `isValidSlug`). */
  slug: string;
  name: string;
  description?: string;
  emoji?: string;
  driveGrants?: (TargetDrive & { permissions: DrivePermissionType[] })[];
  permissionKeys?: number[];
  grantOn?: CircleGrantOn;
  /** Other identities may address it by id (an emergency contact's device), so it stays the same on a reinstall. */
  id?: string;
}

export const parseAppCircleRequest = (circle: AppCircleRequest): AppCircleAuthorizationParams => ({
  s: circle.slug,
  n: circle.name,
  d: circle.description,
  e: circle.emoji,
  g: circle.driveGrants?.map((grant) => ({
    a: grant.alias,
    t: grant.type,
    p: sumPermissions(grant.permissions),
  })),
  k: circle.permissionKeys,
  o: circle.grantOn,
  i: circle.id,
});

export interface AppDriveAuthorizationParams {
  a: string;
  t: string;
  n: string;
  d: string;
  p: number;
  r?: boolean;
  s?: boolean;
  at?: string;
  /**
   * driveSlug. Required to be stated, but `undefined` is a legitimate value: see
   * {@link TargetDriveAccessRequest.driveSlug}.
   */
  ds: string | undefined;
  /** driveTypeSlug. Required -- every drive has a type, and the app always knows which. */
  ts: string;
  /** sharingModel: what a new drive is created as; absent means collaborative. See {@link TargetDriveAccessRequest.sharingModel}. */
  sm?: DriveSharingModel;
  /** blockEnumeration: see {@link TargetDriveAccessRequest.blockEnumeration}. */
  be?: boolean;
  /** ownerOnly: see {@link TargetDriveAccessRequest.ownerOnly}. */
  oo?: boolean;
  /** requirePayloadHashes: see {@link TargetDriveAccessRequest.requirePayloadHashes}. */
  ph?: boolean;
}

export interface TargetDriveAccessRequest extends TargetDrive {
  name: string;
  description: string;
  permissions: DrivePermissionType[];
  attributes?: Record<string, string>;
  allowAnonymousRead?: boolean;
  allowSubscriptions?: boolean;

  /**
   * The drive half of `/apps/{appSlug}/drives/{driveSlug}`. Only meaningful when the owner does not
   * already have this drive -- an existing drive keeps the slug it was created with, since a slug is
   * an address other identities resolve against.
   *
   * Required to be stated, but `undefined` is a legitimate value: for a *runtime instance* drive --
   * one per feed channel, community or profile -- the owner console derives the slug from `name` when
   * it creates the drive (see `ensureDrive`), because only the owner can list the slugs the owning
   * app's drives already hold and so only it can dedupe two channels that share a name. The server
   * itself derives nothing: whatever reaches it is a stated, valid slug. Every fixed drive names its
   * own slug, which must be a valid slug (see `isValidSlug`).
   */
  driveSlug: string | undefined;

  /**
   * The readable form of this drive's type, shared by every drive of that type (`channel`,
   * `profile`, ...). Required: unlike `driveSlug` it never needs deriving, since the app requesting
   * a drive always knows what kind of drive it is asking for.
   */
  driveTypeSlug: string;

  /**
   * What the drive is created as, when the owner does not have it yet (odin-core
   * docs/zero-knowledge-drive-api-plan.md, step 4): 'private' or 'selectiveShare' makes it zero knowledge from the
   * start, with keys the owner console makes. Absent means collaborative. A drive that exists keeps its model.
   */
  sharingModel?: DriveSharingModel;

  /** Only the owner, the owner's apps and the server may list a new drive's files; others reach a file by its address. */
  blockEnumeration?: boolean;

  /** Only the owner may reach a new drive. */
  ownerOnly?: boolean;

  /** A new drive takes no payload without its hash (odin-core docs/payload-hashes.md). */
  requirePayloadHashes?: boolean;
}

//checks if the authentication token (stored in a cookie) is valid
export const hasValidToken = async (dotYouClient: DotYouClient): Promise<boolean | null> => {
  const client = dotYouClient.createAxiosClient();

  const response = await client.get('/auth/verify-token').catch((_error) => {
    return { status: _error?.response?.status || 404 };
  });

  if (response.status === 403 || response.status === 401) return false;
  if (response.status === 200) return true;
  return null;
};

/** The wire form of a drive permission: the flags summed into one number. */
const sumPermissions = (permissions: DrivePermissionType[]): number =>
  permissions.reduce((acc, permission) => acc + permission, 0);

export const parseDriveAccessRequest = (
  TargetDriveAccessRequest: TargetDriveAccessRequest
): AppDriveAuthorizationParams => {
  return {
    a: TargetDriveAccessRequest.alias,
    t: TargetDriveAccessRequest.type,
    n: TargetDriveAccessRequest.name,
    d: TargetDriveAccessRequest.description,
    p: sumPermissions(TargetDriveAccessRequest.permissions),
    r: TargetDriveAccessRequest.allowAnonymousRead,
    s: TargetDriveAccessRequest.allowSubscriptions,
    at: TargetDriveAccessRequest.attributes
      ? JSON.stringify(TargetDriveAccessRequest.attributes)
      : undefined,
    ds: TargetDriveAccessRequest.driveSlug,
    ts: TargetDriveAccessRequest.driveTypeSlug,
    sm: TargetDriveAccessRequest.sharingModel,
    be: TargetDriveAccessRequest.blockEnumeration,
    oo: TargetDriveAccessRequest.ownerOnly,
    ph: TargetDriveAccessRequest.requirePayloadHashes,
  };
};

export const getRegistrationParams = async (
  returnUrl: string,
  appName: string,
  appId: string,
  /**
   * The app half of `/apps/{appSlug}/drives/{driveSlug}`. Required, and sits next to `appId` because
   * the two together are how the app names itself: the slug is immutable once written and
   * registration is first-come, so a slug another app already holds is refused rather than silently
   * changed. Only meaningful on first registration; extending permissions cannot change it.
   */
  appSlug: string,
  permissionKeys: number[] | undefined,
  circlePermissionKeys: number[] | undefined,
  drives: TargetDriveAccessRequest[],
  circleDrives: TargetDriveAccessRequest[] | undefined,
  circles: string[] | undefined,
  eccPublicKey: CryptoKey,
  host?: string,
  clientFriendlyName?: string,
  state?: string,
  /** Circles to create with the app; optional. See {@link AppCircleRequest}. */
  appCircles?: AppCircleRequest[],
  zkAppKey?: boolean
): Promise<YouAuthorizationParams> => {
  const clientFriendly = clientFriendlyName || `${getBrowser()} | ${getOperatingSystem().name}`;

  const permissionRequest: AppAuthorizationParams = {
    n: appName,
    appId: appId,
    as: appSlug,
    fn: clientFriendly,
    p: permissionKeys?.join(','),
    cp: circlePermissionKeys?.join(','),
    d: JSON.stringify(drives.map(parseDriveAccessRequest)),
    cd: circleDrives ? JSON.stringify(circleDrives.map(parseDriveAccessRequest)) : undefined,
    c: circles?.join(','),
    return: 'backend-will-decide',
    o: undefined,
  };

  if (host) permissionRequest.o = host;
  // Only when there are any, so an app that declares none sends the same request as before.
  if (appCircles?.length)
    permissionRequest.ac = JSON.stringify(appCircles.map(parseAppCircleRequest));

  const publicEccKey = await exportEccPublicKey(eccPublicKey);

  return {
    client_id: appId,
    client_type: 'app',
    client_info: clientFriendly,
    public_key: uint8ArrayToBase64(stringToUint8Array(publicEccKey)),
    permission_request: JSON.stringify(permissionRequest),
    state: state || '',
    redirect_uri: returnUrl,
    cipher: 'aes-gcm',
    ...(zkAppKey ? { zk_app_key: '1' } : {}),
  };
};

interface AppAuthorizationExtendParams {
  appId: string;

  p: string | undefined;
  d: string | undefined;

  c: string | undefined;
  cp?: string | undefined;
  cd?: string | undefined;

  return: string;
}

export const getExtendAppRegistrationParams = (
  appId: string,
  drives: TargetDriveAccessRequest[],
  circleDrives: TargetDriveAccessRequest[] | undefined,
  permissionKeys: number[] | undefined,
  needsAllConnectedOrCircleIds: boolean | string[] | undefined,
  returnUrl: string
): AppAuthorizationExtendParams => {
  const params: AppAuthorizationExtendParams = {
    appId: appId,
    d: JSON.stringify(drives.map(parseDriveAccessRequest)),
    p: permissionKeys?.join(','),
    c: Array.isArray(needsAllConnectedOrCircleIds)
      ? JSON.stringify(needsAllConnectedOrCircleIds)
      : needsAllConnectedOrCircleIds
        ? JSON.stringify([AUTO_CONNECTIONS_CIRCLE_ID, CONFIRMED_CONNECTIONS_CIRCLE_ID])
        : undefined,
    cd: circleDrives ? JSON.stringify(circleDrives.map(parseDriveAccessRequest)) : undefined,
    return: returnUrl,
  };

  return params;
};

export const exchangeDigestForToken = async (
  dotYouClient: DotYouClient,
  base64ExchangedSecretDigest: string
): Promise<{
  base64ClientAuthTokenCipher: string;
  base64ClientAuthTokenIv: string;
  base64SharedSecretCipher: string;
  base64SharedSecretIv: string;
  /** What sealed the two ciphers. Absent from an identity server that predates the field: CBC. */
  cipher?: YouAuthCipher;
  /** The app's zero-knowledge key sealed to the sign-in's public key, when asked for. */
  zkAppKey?: string | null;
}> => {
  const axiosClient = dotYouClient.createAxiosClient({ overrideEncryption: true });
  const tokenResponse = await axiosClient
    .post('/youauth/token', {
      secret_digest: base64ExchangedSecretDigest,
    })
    .then((response) => response.data);

  return tokenResponse;
};

export const finalizeAuthentication = async (
  identity: string,
  privateKey: CryptoKey,
  publicKey: string,
  salt: string
): Promise<{
  clientAuthToken: string;
  sharedSecret: string;
  zkAppKey?: Uint8Array;
}> => {
  const importedRemotePublicKey = await importRemotePublicEccKey(publicKey);

  const exchangedSecret = new Uint8Array(
    await getEccSharedSecret(privateKey, importedRemotePublicKey, salt)
  );

  const exchangedSecretDigest = await crypto.subtle.digest('SHA-256', exchangedSecret);
  const base64ExchangedSecretDigest = uint8ArrayToBase64(new Uint8Array(exchangedSecretDigest));

  const dotYouClient = new DotYouClient({
    api: ApiType.App,
    hostIdentity: identity,
  });

  const token = await exchangeDigestForToken(dotYouClient, base64ExchangedSecretDigest);
  const open = openTokenFieldWith(token.cipher);

  const sharedSecret = await open(
    base64ToUint8Array(token.base64SharedSecretCipher),
    base64ToUint8Array(token.base64SharedSecretIv),
    exchangedSecret
  );

  const clientAuthToken = await open(
    base64ToUint8Array(token.base64ClientAuthTokenCipher),
    base64ToUint8Array(token.base64ClientAuthTokenIv),
    exchangedSecret
  );

  return {
    clientAuthToken: uint8ArrayToBase64(clientAuthToken),
    sharedSecret: uint8ArrayToBase64(sharedSecret),
    zkAppKey: token.zkAppKey ? await openZkAppKey(token.zkAppKey, privateKey) : undefined,
  };
};

// A key that doesn't open leaves the device without it, like a token without one: its drives read as locked
const openZkAppKey = async (sealed: string, privateKey: CryptoKey) => {
  try {
    return await zkUnseal(
      sealed,
      new Uint8Array(await crypto.subtle.exportKey('pkcs8', privateKey))
    );
  } catch (error) {
    console.warn('[odin-js] The zero-knowledge app key did not open', error);
    return undefined;
  }
};

/**
 * The decrypt for what the identity server says sealed a token field: the cipher it echoes, which
 * is what we asked for, or CBC when an older server echoes nothing. Anything else is refused: a
 * value we did not ask for is not a downgrade to accept quietly.
 */
export const openTokenFieldWith = (cipher: string | undefined | null) => {
  if (cipher === 'aes-gcm') return gcmDecrypt;
  if (!cipher || cipher === 'aes-cbc') return cbcDecrypt;
  throw new Error(`Token sealed with a cipher this client does not know: '${cipher}'`);
};

export const logout = async (dotYouClient: DotYouClient) => {
  const client = dotYouClient.createAxiosClient();

  await client
    .post('/auth/logout', undefined, {
      validateStatus: () => true,
    })
    .catch((error) => {
      console.error({ error });
      return { status: 400, data: false };
    });
};

export const preAuth = async (dotYouClient: DotYouClient) => {
  const client = dotYouClient.createAxiosClient({ overrideEncryption: true });

  await client
    .post('/notify/preauth', undefined, {
      validateStatus: () => true,
    })
    .catch((error) => {
      console.error({ error });
      return { status: 400, data: false };
    });
};
