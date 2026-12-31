import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiType, DotYouClient } from '../../DotYouClient';
import { getFileHeader, getPayloadBytes } from './DriveFileProvider';

const get = vi.hoisted(() => vi.fn());
vi.mock('./DriveFileHelper', async (original) => ({
  ...(await original<object>()),
  getAxiosClientV2: () => ({ get }),
}));

const client = new DotYouClient({ api: ApiType.App, hostIdentity: 'frodo.dotyou.cloud' });
const drive = { alias: 'a', type: 'b' };
const offline = new Error('offline');

beforeEach(() => {
  get.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('a header', () => {
  it('is asked for again after it could not be read', async () => {
    get.mockRejectedValueOnce(offline);
    await expect(getFileHeader(client, drive, 'file')).rejects.toBe(offline);
    get.mockResolvedValueOnce({ data: { fileMetadata: { appData: { content: '{"name":"A"}' } } } });
    const file = await getFileHeader(client, drive, 'file');
    expect(file?.fileMetadata.appData.content).toEqual({ name: 'A' });
  });
});

describe('a payload', () => {
  const read = (throwOnError?: boolean) =>
    getPayloadBytes(client, drive, 'file', 'key', { throwOnError });

  it('is null when it can’t be read, unless the reason is asked for', async () => {
    get.mockRejectedValue(offline);
    expect(await read()).toBeNull();
    await expect(read(true)).rejects.toBe(offline);
    get.mockRejectedValue({ response: { status: 404 } });
    expect(await read(true)).toBeNull();
  });
});
