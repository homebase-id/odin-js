import { Image } from '@homebase-id/common-app';
import type { CardPhoto } from '../useCardData';

// Same wrapper + cover <img> that Image draws, so `className` means the same thing for both kinds
export const CardImg = ({
  image,
  alt,
  className,
  deferUntilNear,
}: {
  image: CardPhoto;
  alt: string;
  className?: string;
  /** Load the image only once it is near the screen; its tiny preview shows until then */
  deferUntilNear?: boolean;
}) =>
  'src' in image ? (
    <div
      className={`${className?.includes('absolute') ? '' : 'relative'} overflow-hidden ${className ?? ''}`}
    >
      <img src={image.src} alt={alt} className="h-full w-full object-cover" />
    </div>
  ) : (
    <Image
      {...image}
      fileId={image.fileId}
      fileKey={image.fileKey}
      alt={alt}
      className={className}
      deferUntilNear={deferUntilNear}
      fit="cover"
    />
  );
