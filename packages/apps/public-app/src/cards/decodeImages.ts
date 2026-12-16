const OPTIONAL = 'data-card-optional';

const decode = (img: HTMLImageElement, onFailed: (src: string) => void): Promise<void> => {
  const { src } = img;
  return img.decode().catch(() => {
    // a newer render() swapped the source, which rejects this decode
    if (img.src !== src) return decode(img, onFailed);
    if (img.naturalWidth > 0) return;
    onFailed(src);
    // optional also keeps it out of the export snapshot, which would fetch it again and fail
    img.setAttribute(OPTIONAL, '');
    img.style.visibility = 'hidden';
    img.addEventListener(
      'load',
      () => {
        img.removeAttribute(OPTIONAL);
        img.style.visibility = '';
      },
      { once: true }
    );
  });
};

export const decodeImages = (element: ParentNode, onFailed: (src: string) => void) =>
  Promise.all(
    Array.from(element.querySelectorAll<HTMLImageElement>(`img:not([${OPTIONAL}])`)).map((img) =>
      decode(img, onFailed)
    )
  );
