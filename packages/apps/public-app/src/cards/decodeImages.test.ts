import { describe, expect, it, vi } from 'vitest';
import { decodeImages } from './decodeImages';

type FakeImg = {
  src: string;
  style: { visibility: string };
  decode: () => Promise<void>;
  addEventListener: (type: string, listener: () => void) => void;
  fire: (type: string) => void;
};

const fakeImg = (src: string, decode: (img: FakeImg) => Promise<void>) => {
  const listeners: Record<string, () => void> = {};
  const img: FakeImg = {
    src,
    style: { visibility: '' },
    decode: () => decode(img),
    addEventListener: (type, listener) => {
      listeners[type] = listener;
    },
    fire: (type) => listeners[type]?.(),
  };
  return img;
};
const root = (...imgs: FakeImg[]) => ({ querySelectorAll: () => imgs }) as unknown as ParentNode;
const fails = () => Promise.reject(new DOMException('', 'EncodingError'));

describe('decodeImages', () => {
  it('reports nothing for an image a newer render swapped while it decoded', async () => {
    const onFailed = vi.fn();
    const img = fakeImg('/cards/wallpapers/pool.webp', (self) => {
      self.src = '/cards/wallpapers/fern.webp';
      return fails();
    });
    await decodeImages(root(img), onFailed);
    expect(onFailed).not.toHaveBeenCalled();
    expect(img.style.visibility).toBe('');
  });

  it('hides an image that fails to decode until a new source loads', async () => {
    const onFailed = vi.fn();
    const img = fakeImg('/cards/wallpapers/pool.webp', fails);
    await decodeImages(root(img), onFailed);
    expect(onFailed).toHaveBeenCalledWith('/cards/wallpapers/pool.webp');
    expect(img.style.visibility).toBe('hidden');
    img.fire('load');
    expect(img.style.visibility).toBe('');
  });

  it('leaves decoded images alone', async () => {
    const onFailed = vi.fn();
    const img = fakeImg('/cards/wallpapers/pool.webp', () => Promise.resolve());
    await decodeImages(root(img), onFailed);
    expect(onFailed).not.toHaveBeenCalled();
    expect(img.style.visibility).toBe('');
  });
});
