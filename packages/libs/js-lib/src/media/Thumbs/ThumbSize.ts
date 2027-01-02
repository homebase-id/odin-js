import { ImageSize } from '../../core/DriveData/File/DriveFileTypes';

// A third pixel for each point of the screen can't be seen without zooming
const MAX_DENSITY = 2;

/** The pixels to fill a place on the page with */
export const screenPixels = (place: ImageSize, density: number | undefined): ImageSize => {
  const scale = Math.min(density || 1, MAX_DENSITY);
  return {
    pixelWidth: Math.round(place.pixelWidth * scale),
    pixelHeight: Math.round(place.pixelHeight * scale),
  };
};

/**
 * The smallest thumbnail that covers the view, stretched by 10% at most, or else the largest: as `selectThumbSize` in
 * our apps. A cropped picture has to fill both edges, a fitted one only one.
 */
export const selectThumbSize = <T extends ImageSize>(
  view: ImageSize,
  thumbnails: T[],
  crop: boolean
): T | undefined => {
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
