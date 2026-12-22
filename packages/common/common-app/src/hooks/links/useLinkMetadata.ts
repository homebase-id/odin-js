import { SystemFileType, TargetDrive, getPayloadBytes } from '@homebase-id/js-lib/core';
import { byteArrayToString, tryJsonParse, uint8ArrayToBase64 } from '@homebase-id/js-lib/helpers';
import { LinkPreview } from '@homebase-id/js-lib/media';
import {
  getPayloadBytesOverPeer,
  getPayloadBytesOverPeerByGlobalTransitId,
} from '@homebase-id/js-lib/peer';
import { useQuery } from '@tanstack/react-query';
import { useDotYouClientContext } from '../auth/useDotYouClientContext';

export const useLinkMetadata = ({
  odinId,
  globalTransitId,
  targetDrive,
  fileId,
  payloadKey,
  systemFileType,
}: {
  odinId?: string;
  globalTransitId?: string;
  targetDrive: TargetDrive;
  fileId?: string;
  payloadKey: string;
  systemFileType?: SystemFileType;
}) => {
  const dotYouClient = useDotYouClientContext();

  const fetchPayload = async () => {
    if (odinId && dotYouClient.getHostIdentity() !== odinId) {
      if (globalTransitId) {
        return getPayloadBytesOverPeerByGlobalTransitId(
          dotYouClient,
          odinId,
          targetDrive,
          globalTransitId,
          payloadKey,
          { systemFileType, decrypt: true }
        );
      } else if (fileId) {
        return getPayloadBytesOverPeer(dotYouClient, odinId, targetDrive, fileId, payloadKey, {
          systemFileType,
          decrypt: true,
        });
      }
    }

    if (!fileId) return undefined;
    return getPayloadBytes(dotYouClient, targetDrive, fileId, payloadKey, { systemFileType });
  };

  return useQuery({
    queryKey: ['link-metadata', targetDrive.alias, fileId, payloadKey],
    queryFn: async () => {
      const payload = await fetchPayload();
      if (payload === undefined) return [];
      if (!payload) return null;

      // The mobile apps store the preview image itself; its text lives in the descriptor
      if (payload.contentType.startsWith('image/')) {
        return [
          {
            imageUrl: `data:${payload.contentType};base64,${uint8ArrayToBase64(new Uint8Array(payload.bytes))}`,
          } as LinkPreview,
        ];
      }

      return tryJsonParse<LinkPreview[]>(byteArrayToString(new Uint8Array(payload.bytes)));
    },
    staleTime: 1000 * 60 * 60 * 24, // 24 hours
  });
};
