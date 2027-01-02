import { ImageSize } from '../../core/DriveData/File/DriveFileTypes';
import { tinyThumbSize } from './ThumbnailProvider';

// A third pixel for each point of the screen can't be seen without zooming
const MAX_DENSITY = 2;

const scaleSize = ({ pixelWidth, pixelHeight }: ImageSize, scale: number): ImageSize => ({
  pixelWidth: Math.round(pixelWidth * scale),
  pixelHeight: Math.round(pixelHeight * scale),
});

/** The pixels to fill a place on the page with */
export const screenPixels = (place: ImageSize, density: number) =>
  scaleSize(place, Math.min(density, MAX_DENSITY));

/** The size a picture is drawn in when it is fitted into a place */
export const fitInto = (place: ImageSize, picture: ImageSize | undefined) =>
  picture?.pixelWidth && picture.pixelHeight
    ? scaleSize(
        picture,
        Math.min(place.pixelWidth / picture.pixelWidth, place.pixelHeight / picture.pixelHeight)
      )
    : place;

/** The tiny is in a file's list as well, and is no picture to end with */
export const withoutTiny = (thumbnails: ImageSize[] | undefined) =>
  thumbnails?.filter(
    ({ pixelWidth, pixelHeight }) =>
      Math.max(pixelWidth, pixelHeight) > (tinyThumbSize.maxPixelDimension ?? 0)
  );

/**
 * The smallest thumbnail that covers the view, stretched by 10% at most, or else the largest: as `selectThumbSize` in
 * our apps. A cropped picture has to fill both edges, a fitted one only one.
 */
export const selectThumbSize = (
  view: ImageSize,
  thumbnails: ImageSize[],
  crop: boolean
): ImageSize | undefined => {
  const smallestFirst = [...thumbnails].sort(
    (a, b) => Math.max(a.pixelWidth, a.pixelHeight) - Math.max(b.pixelWidth, b.pixelHeight)
  );
  const covers = (thumb: ImageSize) => {
    const isWide = thumb.pixelWidth >= view.pixelWidth * 0.9;
    const isTall = thumb.pixelHeight >= view.pixelHeight * 0.9;
    return crop ? isWide && isTall : isWide || isTall;
  };
  return smallestFirst.find(covers) ?? smallestFirst.at(-1);
};
