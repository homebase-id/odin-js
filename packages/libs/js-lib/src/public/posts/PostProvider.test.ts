import { expect, it, vi } from 'vitest';
import { ApiType, DotYouClient, HomebaseFile } from '../../core/core';
import { GetTargetDriveFromChannelId } from './Channel/PostChannelManager';
import { dsrToListedPostFile, isWithoutText } from './PostProvider';

const TAG = 'b0000000-0000-4000-8000-000000000001';
const fetch = vi.fn();
vi.stubGlobal('fetch', fetch);
vi.stubGlobal('localStorage', { getItem: () => null });
vi.stubGlobal('window', { location: { hostname: 'sam.example', search: '' } });

const listed = (content: object | string, payloads: object[] = [], more: object = {}) =>
  dsrToListedPostFile(
    new DotYouClient({ hostIdentity: 'sam.example', api: ApiType.Guest }),
    {
      fileId: 'f',
      fileMetadata: {
        payloads,
        appData: {
          content: typeof content === 'string' ? content : JSON.stringify(content),
          tags: [TAG],
        },
        ...more,
      },
    } as unknown as HomebaseFile,
    GetTargetDriveFromChannelId(TAG)
  );
const OLD = { key: 'dflt_key', contentType: 'application/json' };
const PICTURE = { key: 'pst_mdi0', contentType: 'image/jpeg' };

it('is as its header has it, a long one too', async () => {
  const post = await listed({ id: 'x', caption: 'We walked...', authorOdinId: 'frodo.example' }, [
    { key: 'pst_text', contentType: 'application/json' },
  ]);
  expect(post?.fileMetadata.appData.content).toMatchObject({ caption: 'We walked...' });
  expect(post?.fileMetadata.originalAuthor).toBe('frodo.example');
  expect(isWithoutText(post!.fileMetadata.appData.content)).toBe(false);
});

it.each(['', '{}', { type: 'Article' }, { caption: ' ' }])(
  'is an old one without text, with its address and picture, for %j',
  async (header) => {
    const post = await listed(header, [OLD, PICTURE]);
    const content = post!.fileMetadata.appData.content;
    expect(isWithoutText(content)).toBe(true);
    expect(content).toMatchObject({
      id: TAG.replace(/-/g, ''),
      channelId: expect.stringContaining('b0000000'),
      primaryMediaFile: { fileKey: 'pst_mdi0', type: 'image/jpeg' },
    });
  }
);

it('is an article by its data type when its header doesn’t say', async () => {
  const typeOf = async (dataType: number) =>
    (await listed('', [OLD], { appData: { content: '', tags: [TAG], dataType } }))!.fileMetadata
      .appData.content.type;
  expect(await typeOf(300)).toBe('Article');
  expect(await typeOf(100)).toBe('Tweet');
});

it('is not listed when it can’t be opened', async () => {
  expect(await listed({ caption: 'x' }, [], { isEncrypted: true })).toBeNull();
  expect(await listed('', [OLD], { appData: { content: '' } })).toBeNull();
});

it('asks for nothing', () => expect(fetch).not.toHaveBeenCalled());
