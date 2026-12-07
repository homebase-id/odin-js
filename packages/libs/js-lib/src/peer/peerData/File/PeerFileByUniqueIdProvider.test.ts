import { expect, test, vi } from 'vitest';
import { getFileHeaderOverPeerByUniqueId } from './PeerFileByUniqueIdProvider';
import { DotYouClient } from '../../../core/DotYouClient';

const ciphertext = 'not-json-ciphertext==';

vi.mock('../../../core/DriveData/File/DriveFileHelper', () => ({
  getAxiosClientV2: () => ({
    get: async () => ({
      data: { fileMetadata: { isEncrypted: true, appData: { content: ciphertext } } },
    }),
  }),
}));

const drive = { alias: 'a', type: 'b' };

test('decrypt: false keeps the raw content of a peer header', async () => {
  const header = await getFileHeaderOverPeerByUniqueId(
    {} as DotYouClient,
    'example.com',
    drive,
    'uid-raw',
    { decrypt: false }
  );
  expect(header?.fileMetadata.appData.content).toBe(ciphertext);
});
