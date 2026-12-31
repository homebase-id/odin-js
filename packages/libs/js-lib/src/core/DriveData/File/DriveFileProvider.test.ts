import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiType, DotYouClient } from '../../DotYouClient';
import { getFileHeader } from './DriveFileProvider';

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
