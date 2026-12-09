import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiType, DotYouClient } from '../../core/DotYouClient';
import type { TargetDrive } from '../../core/core';

// Plain-text frames, so a test can read what the provider sends and feed it notifications
vi.mock('../../core/InterceptionEncryptionUtil', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../core/InterceptionEncryptionUtil')>()),
  encryptData: async (json: string) => json,
}));
vi.mock('../../core/WebsocketData/WebsocketHelpers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../core/WebsocketData/WebsocketHelpers')>()),
  parseMessage: async (e: { data: unknown }) => e.data,
}));

let sockets: FakeWebSocket[];

class FakeWebSocket {
  onopen: (() => void) | null = null;
  onmessage: ((e: unknown) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  onclose: ((e: unknown) => void) | null = null;
  sent: string[] = [];
  closed = false;
  constructor() {
    sockets.push(this);
  }
  close() {
    this.closed = true;
  }
  send(data: string) {
    this.sent.push(data);
  }
}

const driveA: TargetDrive = {
  alias: '11111111-1111-1111-1111-111111111111',
  type: '22222222-2222-2222-2222-222222222222',
};
const driveB: TargetDrive = {
  alias: '33333333-3333-3333-3333-333333333333',
  type: '44444444-4444-4444-4444-444444444444',
};

const client = {
  getType: () => ApiType.Owner,
  getSharedSecret: () => new Uint8Array(16).fill(1),
  createAxiosClient: () => ({
    post: vi.fn().mockResolvedValue({
      data: { authenticationToken64: 'token', sharedSecret: 'AQEBAQEBAQEBAQEBAQEBAQ==' },
    }),
  }),
} as unknown as DotYouClient;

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
  JSON.parse(JSON.parse(JSON.parse(socket.sent[0]).sharedSecretEncryptedOptions).data).drives;

beforeEach(() => {
  sockets = [];
  vi.stubGlobal('WebSocket', FakeWebSocket);
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('WebsocketProviderOverPeer drives', () => {
  it('reconnects with the union of drives when a later subscriber needs another drive, keeping every handler', async () => {
    vi.resetModules();
    const { SubscribeOverPeer } = await import('./WebsocketProviderOverPeer');
    const first = vi.fn();
    const second = vi.fn();

    const firstSubscribe = SubscribeOverPeer(client, 'frodo.dotyou.cloud', [driveA], first);
    await tick();
    await handshake(sockets[0]);
    await firstSubscribe;

    const secondSubscribe = SubscribeOverPeer(client, 'frodo.dotyou.cloud', [driveB], second);
    await tick();
    expect(sockets[0].closed).toBe(true);
    await tick(1000);
    expect(sockets).toHaveLength(2);
    await handshake(sockets[1]);
    await expect(secondSubscribe).resolves.toBeUndefined();
    expect(requestedDrives(sockets[1])).toEqual([driveA, driveB]);

    await receive(sockets[1], 'fileAdded');
    await tick();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('keeps every subscriber through a socket that closes mid-handshake, and resolves them on the reconnect', async () => {
    vi.resetModules();
    const { SubscribeOverPeer } = await import('./WebsocketProviderOverPeer');
    const first = vi.fn();
    const second = vi.fn();

    const firstSubscribe = SubscribeOverPeer(client, 'frodo.dotyou.cloud', [driveA], first);
    await tick();
    sockets[0].onopen?.();
    await tick();
    const secondSubscribe = SubscribeOverPeer(client, 'frodo.dotyou.cloud', [driveB], second);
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

  it('starts fresh with the new drives after the last subscriber leaves', async () => {
    vi.resetModules();
    const { SubscribeOverPeer, UnsubscribeOverPeer } = await import('./WebsocketProviderOverPeer');
    const first = vi.fn();

    const firstSubscribe = SubscribeOverPeer(client, 'frodo.dotyou.cloud', [driveA], first);
    await tick();
    await handshake(sockets[0]);
    await firstSubscribe;
    UnsubscribeOverPeer(first);
    expect(sockets[0].closed).toBe(true);

    const secondSubscribe = SubscribeOverPeer(client, 'frodo.dotyou.cloud', [driveB], vi.fn());
    await tick();
    await handshake(sockets[1]);
    await secondSubscribe;
    expect(requestedDrives(sockets[1])).toEqual([driveB]);
  });
});
