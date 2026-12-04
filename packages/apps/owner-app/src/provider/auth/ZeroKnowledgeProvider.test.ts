import { describe, expect, it, vi } from 'vitest';
import type { DotYouClient } from '@homebase-id/js-lib/core';
import { openZkMasterKeyWithPassword } from './ZeroKnowledgeProvider';

vi.mock('@homebase-id/common-app', () => ({ OWNER_ZK_MASTER_KEY: 'zk', t: (text: string) => text }));

const masterKey = new Uint8Array([1, 2, 3]);
vi.mock('@homebase-id/js-lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@homebase-id/js-lib/auth')>()),
  openZkMasterKey: async () => masterKey,
}));

describe('openZkMasterKeyWithPassword', () => {
  it('opens the key for a session that has no session key to keep it with', async () => {
    const get = async (url: string) => {
      if (url === '/security/zk') return { data: { recoveryPhrase: 'onDevice' } };
      throw Object.assign(new Error('Request failed with status code 400'), { response: { status: 400 } });
    };
    const client = { createAxiosClient: () => ({ get }) } as unknown as DotYouClient;
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(openZkMasterKeyWithPassword(client, 'password')).resolves.toBe(masterKey);
  });
});
