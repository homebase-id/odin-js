import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiType, DotYouClient } from '../DotYouClient';
import type { TargetDrive } from '../core';

// Plain-text frames, so a test can read what the provider sends and feed it notifications
vi.mock('../InterceptionEncryptionUtil', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../InterceptionEncryptionUtil')>()),
  encryptData: async (json: string) => json,
}));
vi.mock('./WebsocketHelpers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./WebsocketHelpers')>()),
  parseMessage: async (e: { data: unknown }) => e.data,
}));

const loadProvider = async () => {
  vi.resetModules();
  return import('./WebsocketProvider');
};

// Lets the cookie path get past its preauth await to `new WebSocket`
const flush = () => new Promise((r) => setTimeout(r, 0));

let captured: { url: string; protocols?: string[] | string; args: unknown }[];
let sockets: FakeWebSocket[];

class FakeWebSocket {
  onopen: (() => void) | null = null;
  onmessage: ((e: unknown) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  onclose: ((e: unknown) => void) | null = null;
  sent: string[] = [];
  closed = false;
  constructor(url: string, protocols?: string[] | string, args?: unknown) {
    captured.push({ url, protocols, args });
    sockets.push(this);
  }
  close() {
    this.closed = true;
  }
  send(data: string) {
    this.sent.push(data);
  }
}

const makeClient = (api: ApiType, headers?: Record<string, string>) => {
  const post = vi.fn().mockResolvedValue({ status: 200 });
  const createAxiosClient = vi.fn().mockReturnValue({ post });
  const client = {
    getType: () => api,
    getSharedSecret: () => new Uint8Array(16).fill(1),
    getRoot: () => 'https://example.com',
    getHeaders: () => headers ?? {},
    createAxiosClient,
  } as unknown as DotYouClient;
  return { client, post, createAxiosClient };
};

const drives: TargetDrive[] = [];

beforeEach(() => {
  captured = [];
  sockets = [];
  vi.stubGlobal('WebSocket', FakeWebSocket);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('WebsocketProvider route selection', () => {
  it('uses the bearer route with the "odin.bearer." subprotocol (base64url) for an App with a token, with no preauth', async () => {
    const { Subscribe } = await loadProvider();
    const { client, post } = makeClient(ApiType.App, { bx0900: 'ab+/cd==' });
    Subscribe(client, drives, () => {}).catch(() => {});
    await flush();
    expect(captured).toHaveLength(1);
    expect(captured[0].url).toBe('wss://example.com/api/v2/notify/ws-token-wasm');
    expect(captured[0].protocols).toEqual(['odin.notify.v1', 'odin.bearer.ab-_cd']);
    expect(post).not.toHaveBeenCalled();
  });

  it('preauths on V2, then uses the app cookie route, when the App has no bx0900 token', async () => {
    const { Subscribe } = await loadProvider();
    const { client, post, createAxiosClient } = makeClient(ApiType.App, {});
    Subscribe(client, drives, () => {}).catch(() => {});
    await flush();
    expect(createAxiosClient).toHaveBeenCalledWith({ overrideEncryption: true });
    expect(post.mock.calls[0][0]).toBe('/notify/preauth');
    expect(captured).toHaveLength(1);
    expect(captured[0].url).toBe('wss://example.com/api/v2/notify/ws-cookie-app');
    expect(captured[0].protocols).toEqual(['odin.notify.v1']);
  });

  it('uses the owner cookie route for the owner console, with no bearer and no preauth', async () => {
    const { Subscribe } = await loadProvider();
    const { client, post } = makeClient(ApiType.Owner, { bx0900: 'ab+/cd==' });
    Subscribe(client, drives, () => {}).catch(() => {});
    await flush();
    expect(captured).toHaveLength(1);
    expect(captured[0].url).toBe('wss://example.com/api/v2/notify/ws-cookie-owner');
    expect(captured[0].protocols).toEqual(['odin.notify.v1']);
    expect(post).not.toHaveBeenCalled();
  });

  it('passes the extra constructor arguments on every route', async () => {
    const args = { headers: { something: 'for react native' } };
    const { Subscribe } = await loadProvider();
    const { client } = makeClient(ApiType.Owner);
    Subscribe(client, drives, () => {}, undefined, undefined, args).catch(() => {});
    await flush();
    expect(captured[0].args).toBe(args);
  });
});

describe('WebsocketProvider drives', () => {
  const driveA: TargetDrive = {
    alias: '11111111-1111-1111-1111-111111111111',
    type: '22222222-2222-2222-2222-222222222222',
  };
  const driveB: TargetDrive = {
    alias: '33333333-3333-3333-3333-333333333333',
    type: '44444444-4444-4444-4444-444444444444',
  };

  const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
  const receive = (socket: FakeWebSocket, notificationType: string) =>
    socket.onmessage?.({ data: { notificationType, data: '{}' } });
  const handshake = async (socket: FakeWebSocket) => {
    socket.onopen?.();
    await tick();
    await receive(socket, 'deviceHandshakeSuccess');
    await tick();
  };
  const requestedDrives = (socket: FakeWebSocket) =>
    JSON.parse(JSON.parse(JSON.parse(socket.sent[0])).data).drives;

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reconnects with the union of drives when a later subscriber needs another drive, keeping every handler', async () => {
    const { Subscribe } = await loadProvider();
    const { client } = makeClient(ApiType.Owner);
    const first = vi.fn();
    const second = vi.fn();

    const firstSubscribe = Subscribe(client, [driveA], first);
    await handshake(sockets[0]);
    await firstSubscribe;

    const secondSubscribe = Subscribe(client, [driveB], second);
    await tick();
    expect(sockets[0].closed).toBe(true);
    await tick(1000);
    expect(sockets).toHaveLength(2);
    await handshake(sockets[1]);
    await expect(secondSubscribe).resolves.toBeUndefined();
    expect(requestedDrives(sockets[1])).toEqual([driveA, driveB]);

    await receive(sockets[1], 'fileAdded');
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('keeps the open socket for a subscriber whose drives it already covers', async () => {
    const { Subscribe } = await loadProvider();
    const { client } = makeClient(ApiType.Owner);

    const firstSubscribe = Subscribe(client, [driveA, driveB], vi.fn());
    await handshake(sockets[0]);
    await firstSubscribe;

    await Subscribe(client, [driveB], vi.fn());
    expect(sockets).toHaveLength(1);
    expect(sockets[0].closed).toBe(false);
  });

  it('starts fresh with the new drives after the last subscriber leaves', async () => {
    const { Subscribe, Unsubscribe } = await loadProvider();
    const { client } = makeClient(ApiType.Owner);
    const first = vi.fn();

    const firstSubscribe = Subscribe(client, [driveA], first);
    await handshake(sockets[0]);
    await firstSubscribe;
    Unsubscribe(first);
    expect(sockets[0].closed).toBe(true);

    const secondSubscribe = Subscribe(client, [driveB], vi.fn());
    await tick();
    await handshake(sockets[1]);
    await secondSubscribe;
    expect(requestedDrives(sockets[1])).toEqual([driveB]);
    await tick(10_000);
    expect(sockets).toHaveLength(2);
  });

  it('keeps every subscriber through a socket that closes mid-handshake, and resolves them on the reconnect', async () => {
    const { Subscribe } = await loadProvider();
    const { client } = makeClient(ApiType.Owner);
    const first = vi.fn();
    const second = vi.fn();

    const firstSubscribe = Subscribe(client, [driveA], first);
    sockets[0].onopen?.();
    await tick();
    const secondSubscribe = Subscribe(client, [driveB], second);
    sockets[0].onclose?.({ wasClean: false });

    await tick(1000);
    expect(sockets).toHaveLength(2);
    await handshake(sockets[1]);
    await expect(firstSubscribe).resolves.toBeUndefined();
    await expect(secondSubscribe).resolves.toBeUndefined();
    expect(requestedDrives(sockets[1])).toEqual([driveA, driveB]);
    expect(sockets).toHaveLength(2);

    await receive(sockets[1], 'fileAdded');
    await tick();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('does not leave the handler registered when the subscribe fails', async () => {
    const { Subscribe } = await loadProvider();
    const { client, post } = makeClient(ApiType.App);
    post.mockRejectedValue(new Error('preauth failed'));
    const handler = vi.fn();

    const subscribe = Subscribe(client, [driveA], handler);
    const failed = expect(subscribe).rejects.toBeDefined();
    await tick();
    await failed;

    await handshake(sockets[0]);
    await receive(sockets[0], 'fileAdded');
    expect(handler).not.toHaveBeenCalled();
  });
});
