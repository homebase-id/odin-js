import { describe, expect, it, vi } from 'vitest';
import { decodeImages } from './decodeImages';

type FakeImg = {
  src: string;
  naturalWidth: number;
  style: { visibility: string };
  attributes: Set<string>;
  decode: () => Promise<void>;
  setAttribute: (name: string) => void;
  removeAttribute: (name: string) => void;
  addEventListener: (type: string, listener: () => void) => void;
  fire: (type: string) => void;
};

const fakeImg = (src: string, decode: (img: FakeImg) => Promise<void>) => {
  const listeners: Record<string, () => void> = {};
  const img: FakeImg = {
    src,
    naturalWidth: 0,
    style: { visibility: '' },
    attributes: new Set(),
    decode: () => decode(img),
    setAttribute: (name) => img.attributes.add(name),
    removeAttribute: (name) => img.attributes.delete(name),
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
  it('waits on the new source of an image a newer render swapped while it decoded', async () => {
    const onFailed = vi.fn();
    const decoded: string[] = [];
    const img = fakeImg('/cards/wallpapers/pool.webp', (self) => {
      decoded.push(self.src);
      if (self.src.endsWith('fern.webp')) return Promise.resolve();
      self.src = '/cards/wallpapers/fern.webp';
      return fails();
    });
    await decodeImages(root(img), onFailed);
    expect(decoded).toEqual(['/cards/wallpapers/pool.webp', '/cards/wallpapers/fern.webp']);
    expect(onFailed).not.toHaveBeenCalled();
    expect(img.style.visibility).toBe('');
  });

  it('hides a failed image, and drops it from the snapshot, until a new source loads', async () => {
    const onFailed = vi.fn();
    const img = fakeImg('/cards/wallpapers/pool.webp', fails);
    await decodeImages(root(img), onFailed);
    expect(onFailed).toHaveBeenCalledWith('/cards/wallpapers/pool.webp');
    expect(img.style.visibility).toBe('hidden');
    expect(img.attributes.has('data-card-optional')).toBe(true);
    img.fire('load');
    expect(img.style.visibility).toBe('');
    expect(img.attributes.has('data-card-optional')).toBe(false);
  });

  it('leaves an image that loaded alone even when decode() rejects', async () => {
    const onFailed = vi.fn();
    const img = fakeImg('/cards/wallpapers/pool.webp', fails);
    img.naturalWidth = 1080;
    await decodeImages(root(img), onFailed);
    expect(onFailed).not.toHaveBeenCalled();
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
