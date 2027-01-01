import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const OWNER_APP_ID = 'ac126e09-54cb-4878-a690-856be692da16';

const handlers: Record<string, (event: unknown) => void> = {};
const openWindow = vi.fn();
const matchAll = vi.fn();

const tap = async (typeId: string) => {
  let done: Promise<unknown> | undefined;
  handlers.notificationclick({
    notification: { close: () => undefined, data: { options: { appId: OWNER_APP_ID, typeId, tagId: 'tag' } } },
    waitUntil: (promise: Promise<unknown>) => (done = promise),
  });
  await done;
};

describe('a tapped notification', () => {
  beforeEach(() => {
    openWindow.mockReset();
    matchAll.mockResolvedValue([]);
  });

  beforeAll(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.stubGlobal('self', {
      addEventListener: (type: string, handler: (event: unknown) => void) =>
        (handlers[type] = handler),
      location: { origin: 'https://frodo.dotyou.cloud' },
      clients: { matchAll, openWindow },
    });
    await import('./sw');
  });

  it.each([
    ['a shard request', '260e370d-85d5-4ed9-92ed-bb2b36b0f73c', '/owner/security/release-shards'],
    ['the security risk report', '959f197f-4f97-4ff1-b36e-eb237b79eda1', '/owner/security/overview'],
    ['a new follower', '2cc468af-109b-4216-8119-542401e32f4d', '/owner/notifications?notification=tag'],
  ])('opens the page for %s', async (_, typeId, path) => {
    await tap(typeId);
    expect(openWindow).toHaveBeenCalledWith(`https://frodo.dotyou.cloud${path}`);
  });

  it('tells a security page that is already open to refresh', async () => {
    const url = 'https://frodo.dotyou.cloud/owner/security/release-shards';
    const openTab = { url, focus: vi.fn(), postMessage: vi.fn() };
    matchAll.mockResolvedValue([openTab]);
    await tap('260e370d-85d5-4ed9-92ed-bb2b36b0f73c');
    expect(openTab.postMessage).toHaveBeenCalledWith({ refresh: true });
    expect(openTab.focus).toHaveBeenCalled();
    expect(openWindow).not.toHaveBeenCalled();
  });
});
