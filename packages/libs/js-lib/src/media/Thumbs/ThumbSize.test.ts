import { describe, expect, it } from 'vitest';
import { screenPixels, selectThumbSize } from './ThumbSize';

const size = (pixelWidth: number, pixelHeight: number) => ({ pixelWidth, pixelHeight });
const LANDSCAPE = [size(1080, 810), size(320, 240), size(640, 480)];

describe('selectThumbSize', () => {
  // The cases of our apps (ThumbSizeSelectionTest.kt)
  it.each([
    ['smaller than all', size(70, 90), false, 320],
    ['between two', size(500, 400), false, 640],
    ['as large as one', size(640, 480), false, 640],
    ['larger than all', size(2000, 2000), false, 1080],
    ['fitted in a taller place, only its width counts', size(240, 500), false, 320],
    ['up to 10% larger than the picture', size(700, 525), false, 640],
    ['more than 10% larger', size(720, 540), false, 1080],
    ['fitted in a square', size(300, 300), false, 320],
    ['cropped to a square', size(300, 300), true, 640],
  ])('%s', (_, view, crop, width) => {
    expect(selectThumbSize(view, LANDSCAPE, crop)?.pixelWidth).toBe(width);
  });

  it('has nothing to choose without thumbnails', () => {
    expect(selectThumbSize(size(300, 300), [], false)).toBeUndefined();
  });

  it.each([
    // place, density, fitted, cropped to a square
    [100, 1, 320, 320],
    [100, 2, 320, 320],
    [100, 3, 320, 320],
    [343, 1, 320, 640],
    [343, 2, 640, 1080],
    [343, 3, 640, 1080],
    [700, 1, 640, 1080],
    [700, 2, 1080, 1080],
  ])('a place %i wide with density %i', (width, density, fitted, cropped) => {
    const fit = screenPixels(size(width, (width * 3) / 4), density);
    const square = screenPixels(size(width, width), density);
    expect(selectThumbSize(fit, LANDSCAPE, false)?.pixelWidth).toBe(fitted);
    expect(selectThumbSize(square, LANDSCAPE, true)?.pixelWidth).toBe(cropped);
  });
});

describe('screenPixels', () => {
  it.each([
    [undefined, 300],
    [1, 300],
    [1.5, 450],
    [2, 600],
    [3, 600],
  ])('density %s', (density, width) => {
    expect(screenPixels(size(300, 200), density).pixelWidth).toBe(width);
  });
});
