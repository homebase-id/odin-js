import { SegmentedVideoMetadata } from '@homebase-id/js-lib/media';
import { useEffect } from 'react';
import { useHlsManifest } from '../../hooks/video/useHlsManifest';
import { OdinVideoProps } from './OdinVideo';
import { HomebaseFile } from '@homebase-id/js-lib/core';
import type Hls from 'hls.js';

interface OdinHlsProps extends OdinVideoProps {
  videoFileHeader: HomebaseFile;
  videoMetaData: SegmentedVideoMetadata;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  onFatalError?: () => void;
}

export const HlsSource = ({
  dotYouClient,
  odinId,
  targetDrive,
  fileId,
  globalTransitId,
  fileKey,
  // videoMetaData,
  videoRef,
  onFatalError,
  systemFileType,
  lastModified,
}: OdinHlsProps) => {
  const { data: hlsManifest } = useHlsManifest(
    dotYouClient,
    odinId,
    fileId,
    globalTransitId,
    fileKey,
    targetDrive,
    systemFileType,
    lastModified
  ).fetch;

  useEffect(() => {
    const errorHandler = (e: unknown) => {
      console.error('[Odin-Video]-HLS', e);
      onFatalError && onFatalError();
    };

    videoRef.current?.addEventListener('error', errorHandler);
    return () => videoRef.current?.removeEventListener('error', errorHandler);
  });

  useEffect(() => {
    if (!hlsManifest) return;
    let hlsInstance: Hls | undefined;
    let isGone = false;

    const play = async () => {
      // More than half of an app's first script, so it is fetched when there is such a video
      const { default: Hls } = await import('hls.js');
      if (isGone || !videoRef.current) return;
      if (!Hls.isSupported()) {
        console.log('HLS is not supported');
        return;
      }

      hlsInstance = new Hls({
        xhrSetup: (xhr, url) => {
          const headers = url.includes('/api/v2/')
            ? dotYouClient.getHeadersV2()
            : dotYouClient.getHeaders();
          for (const [key, value] of Object.entries(headers)) {
            xhr.setRequestHeader(key, value);
          }
        },
      });
      hlsInstance.attachMedia(videoRef.current);

      hlsInstance.on(Hls.Events.ERROR, (event, data) => {
        console.error('[Odin-Video]-HLS', data);
        onFatalError && onFatalError();
      });
      hlsInstance.loadSource(hlsManifest);
    };
    play().catch((e) => {
      console.error('[Odin-Video]-HLS', e);
      if (!isGone) onFatalError && onFatalError();
    });

    return () => {
      isGone = true;
      hlsInstance?.destroy();
    };
  }, [hlsManifest]);

  return null;
};
