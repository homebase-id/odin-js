import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DotYouClient } from '@homebase-id/js-lib/core';
import { openZkMasterKeyWithPassword } from './ZeroKnowledgeProvider';

// common-app's index reads `window` on import.
vi.mock('@homebase-id/common-app', () => ({ t: (text: string) => text }));

const masterKey = new Uint8Array([1, 2, 3]);
vi.mock('@homebase-id/js-lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@homebase-id/js-lib/auth')>()),
  openZkMasterKey: async () => masterKey,
}));

afterEach(() => vi.restoreAllMocks());

const clientFailingSessionKeyWith = (error: Error) => {
  const get = async (url: string) => {
    if (url === '/security/zk') return { data: { recoveryPhrase: 'onDevice' } };
    if (url === '/security/zk/session-key') throw error;
    throw new Error(`unexpected ${url}`);
  };
  return { createAxiosClient: () => ({ get }) } as unknown as DotYouClient;
};

describe('openZkMasterKeyWithPassword', () => {
  it('opens the key for a session from before session keys, which has none to keep it with', async () => {
    const noSessionKey = Object.assign(new Error('400'), {
      response: { data: { errorCode: 'passwordLoginRequired' } },
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(
      openZkMasterKeyWithPassword(clientFailingSessionKeyWith(noSessionKey), 'password')
    ).resolves.toBe(masterKey);
    expect(warn).toHaveBeenCalledWith(expect.any(String), noSessionKey);
  });

  it('fails when the session key could not be read for another reason', async () => {
    const serverError = new Error('500');

    await expect(
      openZkMasterKeyWithPassword(clientFailingSessionKeyWith(serverError), 'password')
    ).rejects.toBe(serverError);
  });
});
