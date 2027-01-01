import { useState } from 'react';
import {
  type LinkCardProps,
  LinkPreviewTextual,
  t,
  useDotYouClientContext,
} from '@homebase-id/common-app';
import { tryJsonParse } from '@homebase-id/js-lib/helpers';
import type { LinkPreviewDescriptor } from '@homebase-id/js-lib/media';
import { OdinPayloadImage } from '@homebase-id/ui-lib';

/**
 * A link in a post, from the post's file alone: only its sharp picture is fetched, as any picture. What the web wrote
 * before has the title and the picture together in JSON, which isn't read: such a card says that it is old.
 */
export const LinkCard = ({
  payload,
  targetDrive,
  fileId,
  odinId,
  globalTransitId,
  lastModified,
  probablyEncrypted,
  className,
}: LinkCardProps) => {
  const dotYouClient = useDotYouClientContext();
  const [isLoaded, setIsLoaded] = useState(false);

  const { contentType, descriptorContent, previewThumbnail } = payload;
  const link = tryJsonParse<LinkPreviewDescriptor[]>(descriptorContent || '[]')?.[0];
  if (!link) return null;

  const isOld = contentType?.startsWith('application/json');
  const text = isOld
    ? { url: link.url, title: t('This old link needs to be updated.'), description: link.url }
    : link;
  const size = [
    [link.imageWidth, link.imageHeight],
    [previewThumbnail?.pixelWidth, previewThumbnail?.pixelHeight],
  ].find(([width, height]) => width && height);

  return (
    <div
      className={`overflow-hidden rounded-t-lg ${className ?? ''}`}
      onClick={(e) => e.stopPropagation()}
    >
      <LinkPreviewTextual
        descriptor={text}
        className="bg-primary/10 break-words rounded-t-md p-2"
      />
      {link.hasImage && (previewThumbnail || !isOld) ? (
        <a
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          className="bg-foreground/10 relative block w-full overflow-hidden"
          style={{ aspectRatio: size ? `${size[0]}/${size[1]}` : '16/9' }}
        >
          {previewThumbnail ? (
            <img
              src={`data:${previewThumbnail.contentType};base64,${previewThumbnail.content}`}
              alt=""
              className="absolute inset-0 h-full w-full object-cover blur-sm"
            />
          ) : null}
          {isOld ? null : (
            <OdinPayloadImage
              dotYouClient={dotYouClient}
              odinId={odinId}
              targetDrive={targetDrive}
              fileId={fileId}
              globalTransitId={globalTransitId}
              fileKey={payload.key}
              lastModified={lastModified}
              probablyEncrypted={probablyEncrypted}
              alt={link.title || link.url}
              onLoad={() => setIsLoaded(true)}
              className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${
                isLoaded ? 'opacity-100' : 'opacity-0'
              }`}
            />
          )}
        </a>
      ) : null}
    </div>
  );
};
