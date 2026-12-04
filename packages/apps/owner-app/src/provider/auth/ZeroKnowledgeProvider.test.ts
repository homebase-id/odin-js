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

describe('openZkMasterKeyWithPassword', () => {
  it('opens the key for a session that has no session key to keep it with', async () => {
    const get = async (url: string) => {
      if (url !== '/security/zk') throw new Error('400');
      return { data: { recoveryPhrase: 'onDevice' } };
    };
    const client = { createAxiosClient: () => ({ get }) } as unknown as DotYouClient;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(openZkMasterKeyWithPassword(client, 'password')).resolves.toBe(masterKey);
    expect(warn).toHaveBeenCalled();
  });
});
