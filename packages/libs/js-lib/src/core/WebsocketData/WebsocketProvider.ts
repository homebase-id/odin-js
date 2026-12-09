import { hasDebugFlag, jsonStringify64, drivesEqual } from '../../helpers/helpers';
import { ApiType, DotYouClient } from '../DotYouClient';
import { encryptData, getRandomIv } from '../InterceptionEncryptionUtil';
import { TargetDrive } from '../core';
import {
  parseMessage,
  ParseRawClientNotification,
  RawClientNotification,
} from './WebsocketHelpers';
import {
  WebsocketCommand,
  EstablishConnectionRequest,
  TypedConnectionNotification,
} from './WebsocketTypes';
import { onlineManager } from '@tanstack/react-query';
// The use of onlineManager is pretty much useless for browsers.
// It has been added for better React Native support,
// where the online/offline events are more reliable,
// Added to handle scenario where RN gets flooded with reconnect
// events when in airplane mode.
//

let webSocketClient: WebSocket | undefined;
let activeSs: Uint8Array;

let subscribedDrives: TargetDrive[] | undefined;
let socketDrives: TargetDrive[] = [];

let connectPromise: Promise<void> | undefined = undefined;
let isHandshaked = false;
const PING_INTERVAL = 1000 * 5 * 1;

let pingInterval: NodeJS.Timeout | undefined;
let lastPong: number | undefined;

let reconnectCounter = 0;
let reconnectPromise: Promise<void> | undefined = undefined;

const subscribers: {
  handler: (dotYouClient: DotYouClient, data: TypedConnectionNotification) => void;
  onDisconnect?: () => void;
  onReconnect?: () => void;
}[] = [];

const isDebug = hasDebugFlag();

// Outlives a socket that closes before its handshake, so a subscribe waits for the reconnect
let handshake:
  | { promise: Promise<void>; resolve: () => void; reject: (e: unknown) => void }
  | undefined;

const nextHandshake = () => {
  if (!handshake) {
    let resolve = () => {};
    let reject: (e: unknown) => void = () => {};
    const promise = new Promise<void>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    handshake = { promise, resolve, reject };
  }
  return handshake.promise;
};

const settleHandshake = (error?: unknown) => {
  if (error === undefined) handshake?.resolve();
  else handshake?.reject(error);
  handshake = undefined;
};

// 'odin.notify.v1' is echoed by the server so the browser accepts the 101.
const NOTIFY_SUBPROTOCOL = 'odin.notify.v1';

// A Sec-WebSocket-Protocol bearer: cross-site, a browser can send neither the bx0900 header nor the cookie
const getBearerProtocol = (dotYouClient: DotYouClient): string | undefined => {
  if (dotYouClient.getType() !== ApiType.App) return undefined;
  const token = dotYouClient.getHeaders()['bx0900'];
  if (!token) return undefined;
  // Subprotocol values must be RFC 7230 tokens, so the base64 token is sent base64url-encoded.
  const base64Url = token.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `odin.bearer.${base64Url}`;
};

const ConnectSocket = async (
  dotYouClient: DotYouClient,
  args?: unknown // Extra parameters to pass to WebSocket constructor; Only applicable for React Native...;
) => {
  if (webSocketClient) throw new Error('Socket already connected');

  const apiType = dotYouClient.getType();
  const bearerProtocol = getBearerProtocol(dotYouClient);

  // We're already connecting, return the existing promise
  if (connectPromise) return connectPromise;
  // eslint-disable-next-line no-async-promise-executor
  connectPromise = new Promise<void>(async (resolve, reject) => {
    if (!onlineManager.isOnline()) {
      if (isDebug)
        console.debug('[WebsocketProvider] Offline, ConnectSocket: skipping connection attempt');
      reconnectPromise = undefined;
      reject('[WebsocketProvider] Offline, cannot connect');
      return;
    }

    if (apiType === ApiType.App && !bearerProtocol) {
      // we need to preauth before we can connect
      await dotYouClient
        .createAxiosClient({ overrideEncryption: true })
        .post('/notify/preauth', undefined, {
          validateStatus: () => true,
        })
        .catch(() => {
          reconnectPromise = undefined;
          reject('[WebsocketProvider] Preauth failed');
        });
    }

    // One route per cookie: an app on the identity's own host sends the owner cookie too
    const host = dotYouClient.getRoot().split('//')[1];
    const route = bearerProtocol
      ? 'ws-token-wasm'
      : apiType === ApiType.Owner
        ? 'ws-cookie-owner'
        : 'ws-cookie-app';
    const url = `wss://${host}/api/v2/notify/${route}`;
    const protocols = bearerProtocol ? [NOTIFY_SUBPROTOCOL, bearerProtocol] : [NOTIFY_SUBPROTOCOL];

    // The third argument is the node `ws` client's options (tests, node); browsers take two.
    const Socket = WebSocket as unknown as new (
      url: string,
      protocols?: string | string[],
      options?: unknown
    ) => WebSocket;
    webSocketClient = new Socket(url, protocols, args);
    if (isDebug)
      console.debug(`[WebsocketProvider] WebSocket object created, attempting connection`);
    reconnectPromise = undefined;
    isHandshaked = false;

    webSocketClient.onopen = () => {
      socketDrives = subscribedDrives ?? [];
      const establishConnectionRequest: EstablishConnectionRequest = {
        drives: socketDrives,
        waitTimeMs: 2000,
        batchSize: 1,
      };

      Notify({
        command: 'establishConnectionRequest',
        data: JSON.stringify(establishConnectionRequest),
      });
    };

    const setupPing = () => {
      lastPong = Date.now();
      pingInterval = setInterval(() => {
        if (lastPong && Date.now() - lastPong > PING_INTERVAL * 2) {
          if (!onlineManager.isOnline()) {
            if (isDebug) console.debug(`[WebsocketProvider] Offline, ConnectSocket: skipping ping`);
            return;
          }

          // 2 ping intervals have passed without a pong, reconnect
          if (isDebug) console.debug(`[WebsocketProvider] Ping timeout`);
          ReconnectSocket(dotYouClient, args);
          return;
        }
        Notify({
          command: 'ping',
        } as WebsocketCommand);
      }, PING_INTERVAL);
    };

    webSocketClient.onmessage = async (e) => {
      const notification: RawClientNotification = await parseMessage(e, activeSs);

      if (notification.notificationType === 'error') {
        console.warn('[WebsocketProvider] Error:', notification.data);
      }

      if (!isHandshaked) {
        // First message must be acknowledgement of successful handshake
        if (notification.notificationType == 'deviceHandshakeSuccess') {
          if (isDebug) console.debug(`[WebsocketProvider] Device handshake success`);
          isHandshaked = true;
          reconnectCounter = 0;
          setupPing();
          resolve();
          settleHandshake();
          return;
        }
      }

      if (isDebug) console.debug(`[WebsocketProvider] `, notification);
      if (notification.notificationType === 'pong') lastPong = Date.now();

      const parsedNotification = ParseRawClientNotification(notification);
      subscribers.map(
        async (subscriber) => await subscriber.handler(dotYouClient, parsedNotification)
      );
    };

    webSocketClient.onerror = (e) => {
      console.log('[WebsocketProvider] Error:', e); // Grok says console.error may causes issues in React Native
    };

    webSocketClient.onclose = (e) => {
      if (isDebug) {
        if (e.wasClean) {
          console.debug('[WebsocketProvider] Connection closed cleanly', e);
        } else {
          console.debug('[WebsocketProvider] Connection closed unexpectedly', e);
        }
      }

      ReconnectSocket(dotYouClient, args);
    };
  });

  return connectPromise;
};

const ReconnectSocket = async (
  dotYouClient: DotYouClient,
  args?: unknown // Extra parameters to pass to WebSocket constructor; Only applicable for React Native...; TODO: Remove this
) => {
  if (reconnectPromise) return;

  reconnectPromise = new Promise<void>((resolve, reject) => {
    if (isDebug) console.debug('[WebsocketProvider] Reconnecting - Force disconnect');
    reconnectCounter++;
    subscribers.map((subscriber) => subscriber.onDisconnect && subscriber.onDisconnect());

    if (webSocketClient) webSocketClient.close(1000, 'Disconnect after timeout');
    webSocketClient = undefined;
    lastPong = undefined;
    connectPromise = undefined;
    clearInterval(pingInterval);

    // Delay the reconnect to avoid a tight loop on network issues
    setTimeout(
      async () => {
        if (!onlineManager.isOnline()) {
          if (isDebug)
            console.debug(`[WebsocketProvider] Offline, ReconnectSocket: skipping reconnect`);
          reconnectPromise = undefined;
          resolve();
          return;
        }

        if (isDebug)
          console.debug(
            `[WebsocketProvider] Reconnecting - Delayed reconnect #${reconnectCounter} at ${Date.now()}ms`
          );

        try {
          await ConnectSocket(dotYouClient, args);
        } catch (e) {
          console.error('[WebsocketProvider] Reconnect failed', e);
          reject();
          settleHandshake(e);

          // Grok recommends we try to disable the recursive call - it'll fallback to Ping timeouts: ReconnectSocket(dotYouClient, drives, args);
          return;
        }
        subscribers.map((subscriber) => subscriber.onReconnect && subscriber.onReconnect());

        resolve();
      },
      Math.min(500 * reconnectCounter, 5000)
    ); //500ms*n, 5s delay max
  });
};

const DisconnectSocket = async () => {
  try {
    if (!webSocketClient) console.warn('No active client to disconnect');
    else {
      // Don't let the close event reconnect it
      webSocketClient.onclose = null;
      webSocketClient.close(1000, 'Normal Disconnect');
    }
  } catch {
    // Ignore any errors on close, as we always want to clean up
  }
  if (isDebug) console.debug(`[WebsocketProvider] Client disconnected`);
  isHandshaked = false;
  connectPromise = undefined;
  webSocketClient = undefined;
  subscribedDrives = undefined;
  clearInterval(pingInterval);
  settleHandshake('[WebsocketProvider] Disconnected');

  // if there are still subscribes, inform them that the connection was closed
  subscribers.map((subscriber) => subscriber.onDisconnect && subscriber.onDisconnect());
  subscribers.length = 0;
};

export const Subscribe = async (
  dotYouClient: DotYouClient,
  drives: TargetDrive[],
  handler: (dotYouClient: DotYouClient, data: TypedConnectionNotification) => void,
  onDisconnect?: () => void,
  onReconnect?: () => void,
  args?: unknown, // Extra parameters to pass to WebSocket constructor; Only applicable for React Native...; TODO: Remove this,
  refId?: string,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _useV2?: boolean // Every socket is V2 now
): Promise<void> => {
  const apiType = dotYouClient.getType();
  const sharedSecret = dotYouClient.getSharedSecret();
  if ((apiType !== ApiType.Owner && apiType !== ApiType.App) || !sharedSecret) {
    throw new Error(`[WebsocketProviderOverPeer] is not supported for ApiType: ${apiType}`);
  }

  activeSs = sharedSecret;
  if (subscribers.some((subscriber) => subscriber.handler === handler)) return;

  if (!onlineManager.isOnline()) {
    if (isDebug)
      console.debug('[WebsocketProvider] Offline, Subscribe: skipping subscription connection');
    return Promise.resolve();
  }

  subscribers.push({ handler, onDisconnect, onReconnect });
  if (isDebug) console.debug(`[WebsocketProvider] New subscriber (${subscribers.length})`, refId);

  const missing = drives.filter((drive) => !subscribedDrives?.some((d) => drivesEqual(d, drive)));
  subscribedDrives = [...(subscribedDrives ?? []), ...missing];

  try {
    // Already connected, no need to initiate a new connection
    if (webSocketClient && !missing.length) return;
    if (!webSocketClient) {
      await Promise.race([ConnectSocket(dotYouClient, args), nextHandshake()]);
      return;
    }

    // The socket lacks some of these drives: once it's up, reconnect it with all of them
    if (!isHandshaked) await nextHandshake();
    if (drives.every((drive) => socketDrives.some((d) => drivesEqual(d, drive)))) return;
    ReconnectSocket(dotYouClient, args);
    await nextHandshake();
  } catch (error) {
    Unsubscribe(handler);
    throw error;
  }
};

export const Unsubscribe = (
  handler: (dotYouClient: DotYouClient, data: TypedConnectionNotification) => void
) => {
  const index = subscribers.findIndex((subscriber) => subscriber.handler === handler);
  if (index !== -1) {
    subscribers.splice(index, 1);

    if (subscribers.length === 0 && isHandshaked) {
      DisconnectSocket();
    }
  }
};

export const Notify = async (command: WebsocketCommand) => {
  if (!webSocketClient) throw new Error('No active websocket to message across');

  if (!onlineManager.isOnline()) {
    if (isDebug) console.debug('[WebsocketProvider] Offline, Notify: skipping notify');
    return;
  }

  if (isDebug) console.debug(`[WebsocketProvider] Send command (${JSON.stringify(command)})`);

  const json = jsonStringify64(command);
  const payload = await encryptData(json, getRandomIv(), activeSs);

  webSocketClient.send(JSON.stringify(payload));
};
