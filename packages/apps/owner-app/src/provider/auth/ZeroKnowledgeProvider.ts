import {
  CreateDriveRequest,
  DotYouClient,
  createDrive,
  TargetDrive,
  ZeroKnowledgeSharingModel,
  getDrives,
  getDrivesByType,
  getKnownOdinErrorMessages,
} from '@homebase-id/js-lib/core';
import {
  bip39Decode,
  bip39Encode,
  base64ToUint8Array,
  formatGuidId,
  stringGuidsEqual,
  uint8ArrayToBase64,
} from '@homebase-id/js-lib/helpers';
import {
  PasswordRecovery,
  ZkAppKeys,
  ZkAppKeysRequest,
  ZkConvertDriveKeepingKeyRequest,
  ZkConvertDriveRequest,
  ZkKeysRequest,
  ZkPhraseCopiesRequest,
  ZkPhraseRecovery,
  ZkSigningKeyRequest,
  ConfigureShardsRequest,
  FriendToDealTo,
  ZkStatus,
  dealToFriends,
  getPhraseCheck,
  makePhraseCopies,
  appsGrantedDrive,
  makeAppKeyBackfill,
  missingAppCopies,
  makeConversionKeepingKey,
  makeSigningKey,
  makeZkDriveKeys,
  makeZkKeys,
  needsSigningKeyCopy,
  openZkMasterKey,
  recoverWithPhrase,
  sealAppKeyToSignIn,
  sealPassword,
  zkLock,
  zkOpen,
} from '@homebase-id/js-lib/auth';
import { OWNER_ZK_MASTER_KEY, t } from '@homebase-id/common-app';
import { SHARD_RECOVERY_DRIVE } from '../app/wellKnownDrives';
import { GetAppClients } from '../app/AppManagementProvider';
import { PlayerType, type DealerShardConfig, type ShamirDealPlan } from './ShamirProvider';
import {
  encryptRecoveryKey,
  getPublicKey,
  getNonce,
  getSalts,
  prepareAuthPassword,
  preparePasswordProof,
  type NonceData,
} from './AuthenticationHelper';

// The owner's zero-knowledge keys (odin-core docs/zero-knowledge-keys-plan.md) and recovery in the
// browser (docs/zero-knowledge-recovery-plan.md). The browser makes and opens every key; the
// identity server only stores the locked copies. The password is needed only at login and at a
// password change.

/** Whether the deal must be dealt again, which a password login does (`ZkStatus.dealNeedsDealing`). */
export const getDealNeedsDealing = async (dotYouClient: DotYouClient) =>
  !!(await getZkStatus(dotYouClient)).dealNeedsDealing;

const getZkStatus = async (dotYouClient: DotYouClient): Promise<ZkStatus> =>
  dotYouClient
    .createAxiosClient()
    .get<ZkStatus>('/security/zk')
    .then((response) => response.data);

const saveZkKeys = async (dotYouClient: DotYouClient, request: ZkKeysRequest) =>
  dotYouClient.createAxiosClient().post('/security/zk/keys', request);

const saveSigningKey = async (dotYouClient: DotYouClient, request: ZkSigningKeyRequest) =>
  dotYouClient.createAxiosClient().post('/security/zk/signing-key', request);

/** Made where the identity is found to have none. The server keeps the first one stored: whoever loses the race uses the other's. */
const ensureSigningKey = async (dotYouClient: DotYouClient, status: ZkStatus, masterKey: Uint8Array) => {
  if (status.signingPublicKeyJwk) return;

  await saveSigningKey(dotYouClient, await makeSigningKey(masterKey)).catch((error) => {
    if (error?.response?.data?.errorCode !== 'zeroKnowledgeKeysAlreadySet') throw error;
  });
};

/** Opened only to lock an app's copy, never kept. Undefined when a reset forgot the key that locked it. */
const openSigningPrivateKey = async (dotYouClient: DotYouClient, masterKey: Uint8Array) => {
  let status = await getZkStatus(dotYouClient);
  if (!status.signingPublicKeyJwk) {
    // A session that began before the identity had one: no login has made it yet
    await ensureSigningKey(dotYouClient, status, masterKey);
    status = await getZkStatus(dotYouClient);
  }

  const locked = status.zkMasterKeyEncryptedSigningPrivateKey;
  if (!locked) return undefined;
  return zkOpen(locked, masterKey).catch((error) => {
    console.warn('The signing key does not open with this zero-knowledge master key', error);
    return undefined;
  });
};

/** Before an app is given the permission to sign: the server refuses it without a signing key, and none is saved for a copy that can't be written. */
export const prepareSigningKeyFor = async (dotYouClient: DotYouClient, masterKey: Uint8Array, appId?: string) => {
  if (!(await openSigningPrivateKey(dotYouClient, masterKey)))
    throw new Error(t('The signing key cannot be opened, so no app can be given the permission to sign documents'));
  if (!appId) return;

  const lockedAppKey = (await getZkAppKeys(dotYouClient)).find(isClientIdOf(appId))?.zkMasterKeyEncryptedAppKey;
  if (lockedAppKey)
    await zkOpen(lockedAppKey, masterKey).catch(() => {
      throw new Error(t("This app's key cannot be opened, so it cannot be given the permission to sign documents"));
    });
};

// These want the password itself, not just the session, so the login proves it again. Each copy is
// written only when it's missing: it's sealed, so this browser can't check it.
const saveMissingPasswordCopies = async (dotYouClient: DotYouClient, password: string, status: ZkStatus) => {
  const phrasePublicKeyJwk = !status.hasPasswordCopy ? status.phrasePublicKeyJwk : undefined;
  const shamirPublicKeyJwk = !status.hasShamirPasswordCopy ? status.shamirPublicKeyJwk : undefined;
  if (!phrasePublicKeyJwk && !shamirPublicKeyJwk) return;

  const [phrasePublicKeyEncryptedPassword, shamirPublicKeyEncryptedPassword, currentAuthenticationPasswordReply] =
    await Promise.all([
      phrasePublicKeyJwk ? sealPassword(password, phrasePublicKeyJwk) : undefined,
      shamirPublicKeyJwk ? sealPassword(password, shamirPublicKeyJwk) : undefined,
      preparePasswordProof(dotYouClient, password),
    ]);
  return dotYouClient.createAxiosClient().post('/security/zk/password', {
    phrasePublicKeyEncryptedPassword,
    shamirPublicKeyEncryptedPassword,
    currentAuthenticationPasswordReply,
  });
};

const handOverPhrase = async (dotYouClient: DotYouClient, password: string, nonce: NonceData) =>
  dotYouClient
    .createAxiosClient()
    .post<{ phrase: string }>('/security/zk/phrase-handover', {
      currentAuthenticationPasswordReply: await prepareAuthPassword(password, nonce),
    })
    .then((response) => response.data.phrase);

// The takeover's proof is made while the handover runs: the login has 10 seconds for all of this. Its nonce is
// fetched after the handover's, not beside it: a browser answered both parallel requests with one response, and
// the handover used up the nonce the takeover then sent.
const takeOverPhrase = async (dotYouClient: DotYouClient, password: string, masterKey: Uint8Array) => {
  const handoverNonce = await getNonce(dotYouClient);
  const takeoverNonce = await getNonce(dotYouClient);
  const [phrase, currentAuthenticationPasswordReply] = await Promise.all([
    handOverPhrase(dotYouClient, password, handoverNonce),
    prepareAuthPassword(password, takeoverNonce),
  ]);
  const copies: ZkPhraseCopiesRequest = await makePhraseCopies(phrase, masterKey);

  return dotYouClient.createAxiosClient().post('/security/zk/phrase-takeover', {
    ...copies,
    phrasePublicKeyEncryptedPassword: await sealPassword(password, copies.phrasePublicKeyJwk),
    currentAuthenticationPasswordReply,
  });
};

// For reads only, so a moment's network trouble doesn't lose the key; kept until the page reloads.
let lastSessionKey: Uint8Array | undefined;

const getSessionKey = async (dotYouClient: DotYouClient) => {
  const response = await dotYouClient
    .createAxiosClient()
    .get<{ sessionKey64: string }>('/security/zk/session-key');
  return (lastSessionKey = base64ToUint8Array(response.data.sessionKey64));
};

const convertShardRecoveryDrive = async (
  dotYouClient: DotYouClient,
  request: ZkConvertDriveRequest
) => dotYouClient.createAxiosClient().post('/security/zk/convert-shard-recovery-drive', request);

/**
 * Creates each missing built-in zero-knowledge drive with its keys; the server then sets up the app and circles
 * that waited for it. A drive that fails is left for the next login, and doesn't hold up the others.
 */
const createMissingZkDrives = async (dotYouClient: DotYouClient, masterKey: Uint8Array) => {
  const client = dotYouClient.createAxiosClient();
  const missing = (await client.get<CreateDriveRequest[]>('/security/zk/missing-drives')).data;
  for (const drive of missing) {
    try {
      const { request: zkKeys } = await makeZkDriveKeys(drive.targetDrive.alias, masterKey);
      await createDrive(dotYouClient, { ...drive, zkKeys });
    } catch (error) {
      console.warn(`The private drive ${drive.name} could not be created; the next login tries again`, error);
    }
  }
};

/**
 * The built-in private drives a new identity is missing, then every app's copy of each zero-knowledge drive it is
 * granted, and of the signing key when it may sign documents: the drives first, so their apps get their copies in
 * the same pass. Its failure stops nothing: the next login, or an app's next sign-in, does what is left.
 */
export const completeZkDrivesAndAppKeys = (dotYouClient: DotYouClient, masterKey: Uint8Array) =>
  createMissingZkDrives(dotYouClient, masterKey)
    .catch((error) =>
      console.warn('The built-in private drives could not be listed; the next login tries again', error)
    )
    .then(() => backfillAppKeys(dotYouClient, masterKey))
    .catch((error) =>
      console.warn("The apps' zero-knowledge keys could not be completed; the next login tries again", error)
    );

// Set when first run couldn't deal the automated deal (no zero-knowledge master key in the session
// yet, say): the next password login deals it, if there is still no deal by then.
const AUTOMATED_DEAL_PENDING = 'automated-recovery-pending';

export const rememberAutomatedDealPending = () => {
  try {
    window.localStorage.setItem(AUTOMATED_DEAL_PENDING, 'true');
  } catch {
    // nothing to remember it in: the security page offers it
  }
};

const isAutomatedDealPending = () => {
  try {
    return window.localStorage.getItem(AUTOMATED_DEAL_PENDING) === 'true';
  } catch {
    return false;
  }
};

const forgetAutomatedDealPending = () => {
  try {
    window.localStorage.removeItem(AUTOMATED_DEAL_PENDING);
  } catch {
    // nothing stored
  }
};

// Not getShamirConfiguration: that reads a failure as "no deal", which would deal over one
const getDeal = (dotYouClient: DotYouClient) =>
  dotYouClient
    .createAxiosClient()
    .get<DealerShardConfig | ''>('/security/recovery/config')
    .then((response) => response.data || null);

/**
 * A friend's Shard Recovery write-only public key, served to anyone. `callerMayWrite` says whether they let this
 * identity write there, which they do once they have reviewed its connection: until then the server refuses a deal
 * that gives them a shard (`notReviewedByOwner`).
 */
export const getShardRecoveryPublicKey = (dotYouClient: DotYouClient, odinId: string) =>
  dotYouClient
    .createAxiosClient()
    .get<{ publicKeyJwk: string; isZeroKnowledge: boolean; callerMayWrite: boolean }>(
      `/peer/${encodeURIComponent(odinId)}/apps/recovery/drives/shard-recovery/public-key`
    )
    .then((response) => response.data);

/** A gated friend's Shard Recovery write-only public key; their shard is sealed to it. */
const getGatedFriendPublicKey = async (dotYouClient: DotYouClient, odinId: string) => {
  const key = await getShardRecoveryPublicKey(dotYouClient, odinId);

  // Until they log in once more, their server holds the private key and could release the shard itself
  if (!key.isZeroKnowledge) {
    throw new Error(t('{0} has to log in to Homebase once more before they can hold a shard that needs their approval', odinId));
  }
  return key.publicKeyJwk;
};

/**
 * Deals the shards to friends in this browser: the secret they rebuild never reaches the server
 * (odin-core docs/zero-knowledge-recovery-plan.md, "Building the friends pair"). Throws with a
 * message to show.
 */
export const dealToHolders = async (dotYouClient: DotYouClient, plan: ShamirDealPlan, zkMasterKey: Uint8Array) => {
  const friends: FriendToDealTo[] = await Promise.all(
    plan.players.map(async (p) => {
      if (p.type === PlayerType.Delegate) {
        return { odinId: p.odinId, type: 'delegate', publicKeyJwk: await getGatedFriendPublicKey(dotYouClient, p.odinId) };
      }
      if (p.type === PlayerType.Automatic) return { odinId: p.odinId, type: 'automatic' };
      throw new Error(t('Only friends who approve or release automatically can hold a shard'));
    })
  );
  const request = await dealToFriends(friends, plan.minMatchingShards, zkMasterKey);
  await postDeal(dotYouClient, request, t('Failed to distribute the shards'));
};

/**
 * Deals the deal there is again, to the same holders with the same threshold (`dealNeedsDealing`):
 * after a recovery email change every holder refuses it (it hashed the old address), and a
 * server-made automated deal gives nothing back. False when there is no deal.
 */
const dealAgain = async (dotYouClient: DotYouClient, masterKey: Uint8Array) => {
  const deal = await getDeal(dotYouClient);
  if (!deal) return false;
  if (deal.usesAutomaticRecovery) return await dealAutomatedRecovery(dotYouClient, masterKey);

  await dealToHolders(
    dotYouClient,
    { players: deal.envelopes.map((e) => e.player), minMatchingShards: deal.minMatchingShards },
    masterKey
  );
  return true;
};

/** Sends a deal this browser made; throws with a message to show. */
export const postDeal = (dotYouClient: DotYouClient, request: ConfigureShardsRequest, failure: string) =>
  dotYouClient
    .createAxiosClient()
    .post('/security/recovery/configure-shards', request)
    .catch((error) => {
      console.warn(error);
      // Shamir's own text: circle key copies use the same code. Only the server's untranslated text names the friend.
      if (error?.response?.data?.errorCode === 'notReviewedByOwner') {
        throw new Error(t("A friend you picked hasn't reviewed your connection yet, so they can't hold a shard; ask them to, or pick someone else"));
      }
      throw new Error(getKnownOdinErrorMessages(error) ?? failure);
    });

/**
 * The automated deal, dealt in this browser as a friend deal is, to this host's automated identities
 * (odin-core docs/zero-knowledge-recovery-plan.md, "Building the automated deal"): it gives back the
 * password, and each holder emails the owner a link before it releases its shard. The password copy
 * is written at a password login. False when this host has no automated recovery; throws with a
 * message to show.
 */
export const dealAutomatedRecovery = async (dotYouClient: DotYouClient, masterKey: Uint8Array) => {
  const automated = await dotYouClient
    .createAxiosClient()
    .get<ShamirDealPlan>('/security/recovery/automated-recovery-players', {
      validateStatus: (s) => s === 200 || s === 404,
    })
    .then((response) => (response.status === 200 ? response.data : null));
  if (!automated) return false;

  const request = await dealToFriends(
    automated.players.map((p) => ({ odinId: p.odinId, type: 'automatic' as const })),
    automated.minMatchingShards,
    masterKey,
    { automated: true }
  );
  await postDeal(dotYouClient, request, 'Failed to set up automatic recovery');
  return true;
};

/** One of this identity's drives, with its zero-knowledge keys (owner only). */
const getOwnDrive = async (dotYouClient: DotYouClient, target: TargetDrive) =>
  (await getDrivesByType(dotYouClient, target.type, 1, 10)).results.find((drive) =>
    stringGuidsEqual(drive.targetDriveInfo.alias, target.alias)
  );

/** This identity's Shard Recovery drive, with its zero-knowledge keys (owner only). */
export const getShardRecoveryDrive = (dotYouClient: DotYouClient) => getOwnDrive(dotYouClient, SHARD_RECOVERY_DRIVE);

const getShardRecoveryDriveKey = async (dotYouClient: DotYouClient) =>
  (await getShardRecoveryDrive(dotYouClient))?.zkMasterKeyEncryptedStorageKey;

// Converted, and with a key the current master key opens. After a reset with the recovery key the
// master key is new, so the drive is converted again.
const shardRecoveryDriveOpens = async (lockedKey: string | null | undefined, masterKey: Uint8Array) => {
  if (!lockedKey) return false;

  try {
    await zkOpen(lockedKey, masterKey);
    return true;
  } catch {
    return false;
  }
};

// Never with `lastSessionKey`: a login here or in another tab may have replaced it.
const rememberZkMasterKey = async (masterKey: Uint8Array, sessionKey: Uint8Array) =>
  window.localStorage.setItem(OWNER_ZK_MASTER_KEY, await zkLock(masterKey, sessionKey));

/**
 * The zero-knowledge master key for this owner session, with no password. Undefined when this
 * session has none (it began before this shipped, or the login could not open the keys): the next
 * login stores it.
 */
export const getZkMasterKey = async (dotYouClient: DotYouClient): Promise<Uint8Array | undefined> => {
  const locked = window.localStorage.getItem(OWNER_ZK_MASTER_KEY);
  if (!locked) return undefined;

  if (lastSessionKey) {
    try {
      return await zkOpen(locked, lastSessionKey);
    } catch {
      // A login since, here or in another tab, replaced the session key: read it again
    }
  }
  try {
    return await zkOpen(locked, await getSessionKey(dotYouClient));
  } catch {
    return undefined;
  }
};

/**
 * Runs after every owner login, while the browser still has the password: makes the keys the first
 * time, writes the password copies (the phrase's, the friends') when they are missing, makes the
 * identity's signing key when there is none, beside converting the Shard Recovery drive when it needs
 * it, gives the apps that may sign their copies of the signing key, deals the automated deal again when the server made it (or
 * a reset forgot its copies), and takes the recovery phrase over. Nobody sees any of it. Each step is
 * safe to cut off; the next login picks up where this one stopped.
 */
export const ensureZeroKnowledgeKeys = async (dotYouClient: DotYouClient, password: string) => {
  // The reads don't depend on each other: one round trip instead of three.
  const [status, shardRecoveryDriveKey, sessionKey] = await Promise.all([
    getZkStatus(dotYouClient),
    getShardRecoveryDriveKey(dotYouClient),
    getSessionKey(dotYouClient).catch((error) => {
      console.warn('The session key could not be read; this login keeps no zero-knowledge master key', error);
      return undefined;
    }),
  ]);

  let masterKey: Uint8Array;
  if (!status.zkSaltKek64) {
    const keys = await makeZkKeys(password);
    await saveZkKeys(dotYouClient, keys.request);
    masterKey = keys.masterKey;
  } else {
    masterKey = await openZkMasterKey(password, status);
    // A password change writes the new ones with the keys; a friend deal or a phrase re-entry
    // leaves its copy for this login to write.
    await saveMissingPasswordCopies(dotYouClient, password, status);
  }

  // Only spares pages the password: the steps below, the phrase takeover above all, don't depend on it.
  if (sessionKey) {
    await rememberZkMasterKey(masterKey, sessionKey).catch((error) =>
      console.warn('The zero-knowledge master key could not be kept for this session', error)
    );
  }

  const signingKey = ensureSigningKey(dotYouClient, status, masterKey).catch((error) =>
    console.warn('The signing key could not be stored; the next login tries again', error)
  );
  if (!(await shardRecoveryDriveOpens(shardRecoveryDriveKey, masterKey))) {
    const { request } = await makeZkDriveKeys(SHARD_RECOVERY_DRIVE.alias, masterKey);
    await convertShardRecoveryDrive(dotYouClient, request).catch(async (error) => {
      // A new identity's first login comes before its setup and stops here: the signing key is stored all the same
      await signingKey;
      throw error;
    });
  }

  // Alongside the deal, which doesn't depend on it. After the signing key: the apps' copies are made from it.
  const backfilled = signingKey.then(() => completeZkDrivesAndAppKeys(dotYouClient, masterKey));

  // Before the takeover: a deal dealt here no longer locks the phrase, so the takeover needn't move
  // it. Its own failure stops nothing: the takeover moves an old deal itself, and the next login
  // deals again.
  try {
    // First run's automated deal only while there is no deal: one dealt since, here or elsewhere, stands
    const pending = isAutomatedDealPending();
    const dealt = status.dealNeedsDealing
      ? await dealAgain(dotYouClient, masterKey)
      : pending && !(await getDeal(dotYouClient)) && (await dealAutomatedRecovery(dotYouClient, masterKey));
    if (pending) forgetAutomatedDealPending();
    if (dealt) {
      // The deal leaves its password copy to write, and this login has the password
      await saveMissingPasswordCopies(dotYouClient, password, await getZkStatus(dotYouClient));
    }
  } catch (error) {
    console.warn('The recovery could not be dealt again; the next login tries again', error);
  }
  // The takeover alongside the apps' keys, not after them: while the server holds the phrase, it resets the password
  // without the zero-knowledge master key, and this login has only a few seconds.
  await Promise.all([
    backfilled,
    status.recoveryPhrase === 'onServer' && takeOverPhrase(dotYouClient, password, masterKey),
  ]);
};

// Zero-knowledge app keys (odin-core docs/zero-knowledge-drive-api-plan.md, step 3)

const getZkAppKeys = (dotYouClient: DotYouClient) =>
  dotYouClient
    .createAxiosClient()
    .get<ZkAppKeys[]>('/security/zk/app-keys')
    .then((response) => response.data);

const saveZkAppKeys = (dotYouClient: DotYouClient, request: ZkAppKeysRequest) =>
  dotYouClient.createAxiosClient().post('/security/zk/app-keys', request);

/** Saves what an app is missing: its key, and its copy of each zero-knowledge drive it is granted and of the signing key. */
const backfillAppKey = async (
  dotYouClient: DotYouClient,
  app: ZkAppKeys,
  masterKey: Uint8Array,
  signingPrivateKey?: Uint8Array
) => {
  const backfill = await makeAppKeyBackfill(app, masterKey, signingPrivateKey);
  if (backfill.request) await saveZkAppKeys(dotYouClient, backfill.request);
  return backfill;
};

const GUID_FORMS = [
  /^[0-9a-f]{32}$/i,
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  /^\{[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\}$/i,
  /^\([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\)$/i,
];

// The server takes a client id that parses as a Guid for an app id, and anything else for a slug (case aside)
export const isClientIdOf =
  (clientId: string) => (app: { appId: string; appSlug?: string | null }) => {
    const id = clientId.trim();
    return GUID_FORMS.some((form) => form.test(id))
      ? stringGuidsEqual(app.appId, id.replace(/[{}()]/g, ''))
      : app.appSlug?.toLowerCase() === clientId.toLowerCase();
  };


/**
 * The login's backfill, for every app missing a copy, or for the one `appId` names (after it was granted a drive created
 * zero knowledge, or the permission to sign documents): one app's failure doesn't hold up the others, and its next
 * sign-in, or the next login, fills it in (the signing key's copy: only the next login).
 */
export const backfillAppKeys = async (dotYouClient: DotYouClient, masterKey: Uint8Array, appId?: string) => {
  const apps = (await getZkAppKeys(dotYouClient)).filter((a) => !appId || isClientIdOf(appId)(a));

  // Only when an app waits for its copy; a failure leaves the drives' copies to go on
  const signingPrivateKey = apps.some(needsSigningKeyCopy)
    ? await openSigningPrivateKey(dotYouClient, masterKey).catch((error) => {
        console.warn("The signing key could not be read or made; the next login gives the apps' copies", error);
        return undefined;
      })
    : undefined;

  for (const app of apps.filter(
    (a) => missingAppCopies(a).length || (signingPrivateKey && needsSigningKeyCopy(a))
  )) {
    await backfillAppKey(dotYouClient, app, masterKey, signingPrivateKey).catch((error) =>
      console.warn(`The zero-knowledge keys of app ${app.appSlug} could not be completed`, error)
    );
  }
};

// One app's failure is its own, so the other apps in the sign-in still get their keys
export const sealAppKeysForSignIn = async (
  dotYouClient: DotYouClient,
  clientIds: string[],
  publicKeyJwkBase64Url: string,
  masterKey: Uint8Array
) => {
  const apps = await getZkAppKeys(dotYouClient);
  const results: SealedAppKeyForSignIn[] = [];
  for (const clientId of clientIds) {
    try {
      const app = apps.find(isClientIdOf(clientId));
      if (!app) throw new Error(t('This app is not registered on your identity'));

      const { appKey, locked } = await backfillAppKey(dotYouClient, app, masterKey);
      results.push({
        clientId,
        sealed: await sealAppKeyToSignIn(appKey, publicKeyJwkBase64Url),
        locked,
      });
    } catch (error) {
      results.push({ clientId, error });
    }
  }
  return results;
};

type SealedAppKeyForSignIn =
  | { clientId: string; sealed: string; locked: string }
  | { clientId: string; error: unknown };

// By alias alone: an upgrade link names no type
export const getOwnDriveByAlias = async (dotYouClient: DotYouClient, alias: string) => {
  // By the page count: js-lib leaves the transient drive out of a page, so a full page can look short
  for (let pageNumber = 1; ; pageNumber++) {
    const { results, totalPages } = await getDrives(dotYouClient, { pageNumber, pageSize: 1000 });
    const drive = results.find((d) => stringGuidsEqual(d.targetDriveInfo.alias, alias));
    if (drive || pageNumber >= totalPages) return drive;
  }
};

/** The password the owner typed doesn't open the zero-knowledge master key. */
export class WrongPasswordError extends Error {
  constructor() {
    super(t('Wrong password'));
  }
}

/**
 * The zero-knowledge master key, opened with the owner's password, for a page that needs it when this session holds
 * none. A phrase the server still holds resets the password without the zero-knowledge master key, which would lose
 * every key it locks: it is taken over first, as a login does (a login's takeover may have been cut off).
 */
export const openZkMasterKeyWithPassword = async (dotYouClient: DotYouClient, password: string) => {
  const status = await getZkStatus(dotYouClient);
  const masterKey = await openZkMasterKey(password, status).catch(() => {
    throw new WrongPasswordError();
  });
  if (status.recoveryPhrase === 'onServer') await takeOverPhrase(dotYouClient, password, masterKey);
  // A login from before the session key existed has none: this page then asks for the password again next time.
  await getSessionKey(dotYouClient)
    .then((sessionKey) => rememberZkMasterKey(masterKey, sessionKey))
    .catch((error) => {
      if (error?.response?.data?.errorCode !== 'passwordLoginRequired') throw error;
      console.warn('This session has no zero-knowledge session key; log in again to keep the key', error);
    });
  return masterKey;
};

export interface DriveUpgrade {
  alias: string;
  name?: string;
  sharingModel: ZeroKnowledgeSharingModel;
  ticket?: string;
}

export const driveUpgradeName = (upgrade: DriveUpgrade) => upgrade.name || t('this drive');

/**
 * Upgrades a drive that already exists to zero knowledge, keeping its key (odin-core
 * docs/zero-knowledge-drive-api-plan.md, 3.3 and 4.1): the server hands the key over one last time, this browser locks
 * it with the zero-knowledge master key and with the key of each app granted the drive, and the server drops every copy
 * it could open. The model is what the app that asked for the upgrade wants. A device of an app gets its key at its
 * next sign-in. The caller asks for the password first.
 */
export const makeDriveZeroKnowledge = async (
  dotYouClient: DotYouClient,
  password: string,
  upgrade: DriveUpgrade
) => {
  const { alias, sharingModel } = upgrade;
  const driveId = formatGuidId(alias); // the server reads a Guid from JSON only with dashes
  const client = dotYouClient.createAxiosClient();
  const failed = (error: unknown) => {
    console.warn(error);
    throw new Error(
      getKnownOdinErrorMessages(error) ?? t('{0} could not be made private', driveUpgradeName(upgrade))
    );
  };

  const masterKey = await openZkMasterKeyWithPassword(dotYouClient, password).catch((error) => {
    if (error instanceof WrongPasswordError) throw error;
    return failed(error);
  });

  const [driveKey, apps] = await Promise.all([
    client
      .get<{ storageKey64: string }>(`/security/zk/drives/${driveId}/key-for-conversion`, {
        params: { ticket: upgrade.ticket },
      })
      .then((response) => base64ToUint8Array(response.data.storageKey64)),
    getZkAppKeys(dotYouClient),
  ]).catch(failed);

  const request: ZkConvertDriveKeepingKeyRequest = await makeConversionKeepingKey(
    driveId,
    driveKey,
    masterKey,
    apps
  ).catch(failed);
  await client
    .post('/security/zk/convert-drive', { ...request, sharingModel, ticket: upgrade.ticket })
    .catch(failed);
};

export interface UpgradeConfirm {
  devices: DeviceWithoutAppKey[];
  losesAnonymousReads: boolean;
  losesFollowers: boolean;
}

export interface DeviceWithoutAppKey {
  appSlug: string;
  friendlyName: string;
}

/**
 * The devices that would see a drive as empty once it is zero knowledge, until they sign in again: each device, not
 * revoked, of an app granted the drive that wasn't handed its app's current key (odin-core
 * docs/zero-knowledge-drive-api-plan.md, 4.3). A host that doesn't say which devices hold the key names none.
 */
export const getDevicesWithoutAppKey = async (
  dotYouClient: DotYouClient,
  alias: string
): Promise<DeviceWithoutAppKey[]> => {
  const apps = appsGrantedDrive(await getZkAppKeys(dotYouClient), alias);
  const devices = await Promise.all(
    apps.map(async (app) =>
      (await GetAppClients(dotYouClient, app.appId))
        .filter((device) => !device.isRevoked && device.holdsZkAppKey === false)
        .map((device) => ({ appSlug: app.appSlug, friendlyName: device.friendlyName }))
    )
  );
  return devices.flat();
};

/**
 * For a password change: the keys re-locked with the new password, with the new password sealed
 * to the phrase's and the friends' keys. Undefined while the browser has not made them yet; the next
 * login does.
 */
export const relockZkKeysForNewPassword = async (
  dotYouClient: DotYouClient,
  oldPassword: string,
  newPassword: string
): Promise<ZkKeysRequest | undefined> => {
  const status = await getZkStatus(dotYouClient);
  if (!status.zkSaltKek64) return undefined;

  const masterKey = await openZkMasterKey(oldPassword, status);
  return (await makeZkKeys(newPassword, masterKey, status.phrasePublicKeyJwk, status.shamirPublicKeyJwk)).request;
};

/** Where the recovery phrase is, for the security screens. */
export const getRecoveryPhraseState = async (dotYouClient: DotYouClient) =>
  (await getZkStatus(dotYouClient)).recoveryPhrase;

export const requireZkMasterKey = async (dotYouClient: DotYouClient, toDo: string) => {
  const masterKey = await getZkMasterKey(dotYouClient);
  if (!masterKey) throw new Error(`Log in again with your password to ${toDo}`);
  return masterKey;
};

/** The phrase from its copy locked by the zero-knowledge master key, as the reveal returns it. */
export const openRevealedPhrase = async (dotYouClient: DotYouClient, zkMasterKeyEncryptedPhraseKey: string) =>
  bip39Encode(
    await zkOpen(zkMasterKeyEncryptedPhraseKey, await requireZkMasterKey(dotYouClient, 'show the recovery phrase'))
  );

/** The check value of a typed phrase, for the health check once the phrase was taken over. */
export const getTypedPhraseCheck = async (phrase: string) => getPhraseCheck(await bip39Decode(phrase));

/**
 * After a reset forgot the phrase copies: lock the new zero-knowledge master key with the typed
 * phrase. The password copy follows at the next password login: there is no password here.
 */
export const reenterRecoveryPhrase = async (dotYouClient: DotYouClient, phrase: string) => {
  const masterKey = await requireZkMasterKey(dotYouClient, 'keep your recovery phrase');
  await dotYouClient.createAxiosClient().post('/security/zk/phrase-reentry', await makePhraseCopies(phrase, masterKey));
};

/**
 * Recovery with the phrase, with no login: the password, opened in this browser only, and what a
 * reset needs if there is none or it no longer logs in. 'notTakenOver' when the server still holds
 * the phrase (the page uses the old reset); 'needsReentry' when another recovery reset the password
 * and forgot the phrase's copies, so it can't recover until the owner logs in and types it again.
 */
export const recoverFromPhrase = async (
  dotYouClient: DotYouClient,
  phrase: string
): Promise<PasswordRecovery | 'notTakenOver' | 'needsReentry'> => {
  const response = await dotYouClient
    .createAxiosClient()
    .get<ZkPhraseRecovery>('/auth/owner/zk-phrase-recovery', {
      validateStatus: (s) => s === 200 || s === 404 || s === 409,
    });
  if (response.status === 404) return 'notTakenOver';
  if (response.status === 409) return 'needsReentry';

  return recoverWithPhrase(phrase, response.data);
};

/**
 * When there is no recovered password, or it doesn't log in (someone with the password sealed
 * junk): the reset key (the phrase's or the friends') sets a new one, and the recovered
 * zero-knowledge master key is locked by it. The reset key goes encrypted to the host's key, as the
 * old reset sends the phrase. The other recovery's password copy is written at the next login.
 */
export const resetPasswordWithResetKey = async (
  dotYouClient: DotYouClient,
  recovery: PasswordRecovery,
  newPassword: string
): Promise<boolean> => {
  const [passwordReply, zkKeys, publicKey] = await Promise.all([
    getSalts(dotYouClient).then((salts) => prepareAuthPassword(newPassword, salts)),
    makeZkKeys(newPassword, recovery.zkMasterKey, recovery.phrasePublicKeyJwk, recovery.shamirPublicKeyJwk).then(
      (keys) => keys.request
    ),
    getPublicKey(dotYouClient),
  ]);
  const encryptedResetKey = await encryptRecoveryKey(uint8ArrayToBase64(recovery.resetKey), passwordReply, publicKey);

  return dotYouClient
    .createAxiosClient({ overrideEncryption: true })
    .post('/auth/owner/zk-reset', { encryptedResetKey, passwordReply, zkKeys })
    .then((response) => response.status === 200)
    .catch((error) => {
      console.error(error);
      return false;
    });
};
