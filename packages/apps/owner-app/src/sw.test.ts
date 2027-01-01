import { beforeEach, describe, expect, it, vi } from 'vitest';

const OWNER_APP_ID = 'ac126e09-54cb-4878-a690-856be692da16';

const handlers: Record<string, (event: unknown) => void> = {};
const openWindow = vi.fn();

const tap = async (options: { appId: string; typeId: string; tagId?: string }) => {
  let done: Promise<unknown> | undefined;
  handlers.notificationclick({
    notification: { close: () => undefined, data: { options } },
    waitUntil: (promise: Promise<unknown>) => (done = promise),
  });
  await done;
};

describe('a tapped notification', () => {
  beforeEach(async () => {
    vi.resetModules();
    openWindow.mockReset();
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.stubGlobal('self', {
      addEventListener: (type: string, handler: (event: unknown) => void) =>
        (handlers[type] = handler),
      location: { origin: 'https://frodo.dotyou.cloud' },
      clients: { matchAll: async () => [], openWindow },
    });
    await import('./sw');
  });

  it.each([
    ['a shard request', '260e370d-85d5-4ed9-92ed-bb2b36b0f73c', '/owner/security/release-shards'],
    ['the security risk report', '959f197f-4f97-4ff1-b36e-eb237b79eda1', '/owner/security/overview'],
    ['a new follower', '2cc468af-109b-4216-8119-542401e32f4d', '/owner/notifications?notification=tag'],
  ])('opens the page for %s', async (_, typeId, path) => {
    await tap({ appId: OWNER_APP_ID, typeId, tagId: 'tag' });
    expect(openWindow).toHaveBeenCalledWith(`https://frodo.dotyou.cloud${path}`);
  });
});
