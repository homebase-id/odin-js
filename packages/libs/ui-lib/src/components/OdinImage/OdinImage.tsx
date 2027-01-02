import { useEffect, useRef, useState } from 'react';
import { OdinPreviewImage, OdinPreviewImageProps } from './OdinPreviewImage';
import { OdinThumbnailImage } from './OdinThumbnailImage';
import { OdinPayloadImage } from './OdinPayloadImage';
import Loader from '../ui/Icons/Loader/Loader';
import { Exclamation } from '../ui/Icons/Exclamation';
import { ImageSize } from '@homebase-id/js-lib/core';
import { useIntersection } from '../../hooks/intersection/useIntersection';
import {
  screenPixels,
  selectThumbSize,
  ThumbnailMeta,
  tinyThumbSize,
} from '@homebase-id/js-lib/media';

export interface OdinImageProps
  extends Omit<Omit<OdinPreviewImageProps, 'onLoad'>, 'blockFetchFromServer'> {
  probablyEncrypted?: boolean;

  lazyLoad?: boolean;
  /** Fetch the thumbnail or payload only once the image is within a screen of the viewport; a previewThumbnail still shows at once */
  deferUntilNear?: boolean;
  onLoad?: () => void;
  avoidPayload?: boolean;
  fit?: 'cover' | 'contain';
  position?: 'left' | 'center';
  preferObjectUrl?: boolean; // => Prefer image urls over base64; But the objectUrls are never cleared after use;

  /** The stored sizes, when the file's header is known; without it the server chooses one */
  thumbnails?: ImageSize[];
  /** Full screen: the original replaces the thumbnail once it is there, when the browser can show it */
  withOriginal?: boolean;
  naturalSize?: ImageSize;
  maxWidth?: string;
  /** Stays as large as the previewThumbnail says, also when a smaller thumbnail is what comes, so that nothing moves */
  keepSize?: boolean;
}

const thumblessContentTypes = ['image/svg+xml', 'image/gif'];

const largest = (sizes: ImageSize[] = []) =>
  sizes.reduce<ImageSize | undefined>(
    (max, size) => (max && max.pixelWidth >= size.pixelWidth ? max : size),
    undefined
  );

/** The tiny is in the list as well, and is no picture to end with */
const withoutTiny = (sizes: ImageSize[] | undefined) =>
  sizes?.filter(
    ({ pixelWidth, pixelHeight }) =>
      Math.max(pixelWidth, pixelHeight) > tinyThumbSize.maxPixelDimension
  );

/** The size a picture is drawn in when it is fitted into a place */
const fitInto = (place: ImageSize, picture: ImageSize | undefined): ImageSize => {
  if (!picture?.pixelWidth || !picture.pixelHeight) return place;
  const scale = Math.min(
    place.pixelWidth / picture.pixelWidth,
    place.pixelHeight / picture.pixelHeight
  );
  return {
    pixelWidth: Math.round(picture.pixelWidth * scale),
    pixelHeight: Math.round(picture.pixelHeight * scale),
  };
};

export const OdinImage = ({
  className,
  previewThumbnail,
  probablyEncrypted,
  avoidPayload,
  fit,
  position,
  onLoad,
  lazyLoad = true,
  deferUntilNear,
  thumbnails,
  withOriginal,
  naturalSize: naturalSizeProp,
  maxWidth,
  keepSize,
  ...props
}: OdinImageProps) => {
  const imgFitClassNames = `${fit === 'cover' ? 'w-full h-full object-cover' : fit === 'contain' ? `max-h-[inherit] ${position === 'left' ? 'my-auto' : 'm-auto'} object-contain` : ''}`;

  const wrapperRef = useRef<HTMLPictureElement>(null);
  const previewImgRef = useRef<HTMLImageElement>(null);

  const [isTinyLoaded, setIsTinyLoaded] = useState(false);
  const [isFinal, setIsFinal] = useState(false);
  const [isOriginalLoaded, setIsOriginalLoaded] = useState(false);
  const [isFatalError, setIsFatalError] = useState(false);

  const [isInView, setIsInView] = useState(!lazyLoad);
  useIntersection(wrapperRef, () => setIsInView(true));

  const weDontHaveSourceProps = !props.fileId || !props.fileKey || !props.targetDrive;

  const [isNear, setIsNear] = useState(!deferUntilNear || typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (isNear || !wrapper) return;
    const observer = new IntersectionObserver(
      (entries) => entries.some((entry) => entry.isIntersecting) && setIsNear(true),
      { rootMargin: '100% 0px' }
    );
    observer.observe(wrapper);
    return () => observer.disconnect();
  }, [isNear, deferUntilNear, weDontHaveSourceProps]);

  const [loadSize, setLoadSize] = useState<ImageSize | 'full' | undefined>(undefined);

  const largestThumb = largest(withoutTiny(thumbnails));
  // An old preview has its own size, not the picture's
  const hasPreviewSize = (previewThumbnail?.pixelWidth ?? 0) > 50;
  const isSizeKnown = (keepSize && hasPreviewSize) || !!largestThumb;
  const [naturalSize, setNaturalSize] = useState<ImageSize | undefined>(
    naturalSizeProp || (hasPreviewSize ? previewThumbnail : largestThumb || previewThumbnail)
  );
  const [tinyThumb, setTinyThumb] = useState<ThumbnailMeta | undefined>();

  const calculateSize = () => {
    if (loadSize !== undefined) return;

    const sizes = withoutTiny(thumbnails ?? tinyThumb?.sizes);
    // An svg has no thumbnails, and a file without any has nothing but its original
    if (
      !wrapperRef.current ||
      thumblessContentTypes.includes(
        previewThumbnail?.contentType || tinyThumb?.contentType || ''
      ) ||
      sizes?.length === 0
    ) {
      setLoadSize(avoidPayload ? { pixelHeight: 200, pixelWidth: 200 } : 'full');
      return;
    }

    const place = screenPixels(
      {
        pixelWidth: wrapperRef.current.clientWidth,
        pixelHeight: wrapperRef.current.clientHeight || previewImgRef.current?.clientHeight || 0,
      },
      window.devicePixelRatio
    );
    if (sizes) setLoadSize(selectThumbSize(place, sizes, fit === 'cover'));
    // Without a place it isn't drawn, and shouldn't be fetched
    else if (place.pixelWidth && place.pixelHeight)
      setLoadSize(fit === 'cover' ? place : fitInto(place, naturalSize));
  };

  useEffect(() => {
    // Once we have the tinyThumb, we can calculate the size
    if (isTinyLoaded && isNear) calculateSize();
  }, [isTinyLoaded, isNear]);

  if (weDontHaveSourceProps) return null;

  return (
    <figure
      className={`${className && className?.indexOf('absolute') !== -1 ? '' : 'relative'} overflow-hidden ${fit !== 'cover' ? `${position === 'left' ? 'my-auto' : 'm-auto'} h-auto w-full` : ''} ${
        className ?? ''
      }`}
      ref={wrapperRef}
      data-odinid={props.odinId}
      data-load-size={
        loadSize && loadSize !== 'full'
          ? `${loadSize.pixelWidth}x${loadSize.pixelHeight}`
          : loadSize
      }
      data-natural-size={
        naturalSize ? `${naturalSize.pixelWidth}x${naturalSize.pixelHeight}` : 'none'
      }
      data-probably-encrypted={probablyEncrypted}
      data-fileid={props.fileId}
      data-globaltransitid={props.globalTransitId}
      data-filekey={props.fileKey}
      style={
        naturalSize?.pixelWidth && naturalSize?.pixelHeight && fit !== 'cover'
          ? {
              aspectRatio: `${naturalSize?.pixelWidth}/${naturalSize?.pixelHeight}`,
              maxWidth: maxWidth || (naturalSize.pixelWidth > 50 ? `${naturalSize.pixelWidth}px` : undefined),
            }
          : undefined
      }
    >
      <OdinPreviewImage
        {...props}
        previewThumbnail={previewThumbnail}
        // The picture itself has it once it is there, so that it isn't said twice
        alt={loadSize === undefined ? props.alt : ''}
        onLoad={(naturalSize: ImageSize | undefined, tinyThumb: ThumbnailMeta | undefined) => {
          if (!isSizeKnown) setNaturalSize((oldVal) => naturalSize || oldVal);
          setTinyThumb(tinyThumb);
          setIsTinyLoaded(true);
        }}
        className={`absolute inset-0 transition-opacity delay-500 ${imgFitClassNames} ${fit === 'contain' ? (position === 'left' ? 'object-left' : '') : ''} ${isFinal ? 'opacity-0' : 'opacity-100'}`}
        onError={() => setIsTinyLoaded(true)}
        ref={previewImgRef}
        blur="auto"
        blockFetchFromServer={!isInView}
      />

      {!isFinal && !isFatalError ? <TinyThumbLoader isTinyLoaded={isTinyLoaded} /> : null}
      {loadSize === 'full' ? (
        <OdinPayloadImage
          {...props}
          naturalSize={naturalSize}
          probablyEncrypted={probablyEncrypted}
          style={
            naturalSize?.pixelWidth && naturalSize?.pixelHeight
              ? { aspectRatio: `${naturalSize?.pixelWidth}/${naturalSize?.pixelHeight}` }
              : undefined
          }
          onLoad={() => {
            setIsFinal(true);
            onLoad?.();
          }}
          onError={() => setIsFatalError(true)}
          className={`relative transition-opacity duration-300 ${imgFitClassNames} ${isFinal ? 'opacity-100' : 'opacity-0'}`}
        />
      ) : loadSize !== undefined ? (
        <OdinThumbnailImage
          {...props}
          naturalSize={naturalSize}
          probablyEncrypted={probablyEncrypted}
          loadSize={loadSize}
          style={
            naturalSize?.pixelWidth && naturalSize?.pixelHeight
              ? { aspectRatio: `${naturalSize?.pixelWidth}/${naturalSize?.pixelHeight}` }
              : undefined
          }
          onLoad={(e) => {
            // We re-set the natural size as this would be the max size/thumb of the image
            if (!isSizeKnown)
              setNaturalSize(
                e.currentTarget.naturalWidth && e.currentTarget.naturalHeight
                  ? {
                      pixelWidth: e.currentTarget.naturalWidth,
                      pixelHeight: e.currentTarget.naturalHeight,
                    }
                  : undefined
              );
            setIsFinal(true);
            onLoad?.();
          }}
          onError={() => setIsFatalError(true)}
          className={`relative transition-opacity duration-300 ${imgFitClassNames} ${isSizeKnown && fit !== 'cover' ? 'w-full' : ''} ${isFinal ? 'opacity-100' : 'opacity-0'}`}
        />
      ) : null}
      {withOriginal && isFinal && loadSize !== 'full' ? (
        <OdinPayloadImage
          {...props}
          naturalSize={naturalSize}
          probablyEncrypted={probablyEncrypted}
          onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => {
            setNaturalSize({ pixelWidth: naturalWidth, pixelHeight: naturalHeight });
            setIsOriginalLoaded(true);
          }}
          // The thumbnail stays when this can't be shown
          onError={undefined}
          alt=""
          className={`absolute inset-0 h-full w-full object-contain ${isOriginalLoaded ? '' : 'opacity-0'}`}
        />
      ) : null}
      {isFatalError ? <FatalError /> : null}
    </figure>
  );
};

const TinyThumbLoader = ({ isTinyLoaded }: { isTinyLoaded: boolean }) => (
  <div
    className={`absolute inset-0 flex text-white transition-opacity delay-[2000ms] ${
      isTinyLoaded ? 'opacity-100' : 'opacity-0'
    }`}
  >
    <Loader className="m-auto h-7 w-7" />
  </div>
);

const FatalError = () => (
  <div className={`absolute inset-0 flex items-center justify-center bg-white/75 dark:bg-black/75`}>
    <Exclamation className="mr-2 h-6 w-6" /> <p>Something went wrong</p>
  </div>
);
