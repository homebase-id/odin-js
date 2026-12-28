import { describe, expect, it } from 'vitest';
import { getRangePath, toV2QueryString } from './DriveFileHelper';

describe('getRangePath', () => {
  it('is empty for a whole payload', () => {
    expect(getRangePath()).toEqual({
      startOffset: 0,
      updatedChunkStart: undefined,
      askedLength: 0,
      rangePath: '',
    });
  });

  it('covers bytes 80-223 for a read of 100-200: aligned to 16 bytes, and a block more', () => {
    expect(getRangePath(100, 200)).toEqual({
      startOffset: 20,
      updatedChunkStart: 80,
      askedLength: 144,
      rangePath: '/80/144',
    });
  });

  it('reads from the start of the payload', () => {
    expect(getRangePath(0, 1000).rangePath).toBe('/0/1024');
  });

  it('never starts before the payload', () => {
    expect(getRangePath(5, 20)).toEqual({
      startOffset: 5,
      updatedChunkStart: 0,
      askedLength: 48,
      rangePath: '/0/48',
    });
  });

  it('refuses a range that ends before it starts', () => {
    expect(() => getRangePath(100, 50)).toThrow();
    expect(getRangePath(100, 100).rangePath).toBe('/80/48');
  });

  it('reads to the end with a length of 0 when there is no end', () => {
    expect(getRangePath(50).rangePath).toBe('/32/0');
  });
});

describe('toV2QueryString', () => {
  it('leaves out undefined values, and the ? when nothing is left', () => {
    expect(toV2QueryString({ lastModified: undefined })).toBe('');
    expect(toV2QueryString({ width: 10, height: 20, lastModified: undefined })).toBe(
      '?width=10&height=20'
    );
  });
});
