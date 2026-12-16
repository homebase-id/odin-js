export const decodeImages = (element: ParentNode, onFailed: (src: string) => void) =>
  Promise.all(
    Array.from(element.querySelectorAll<HTMLImageElement>('img:not([data-card-optional])')).map(
      (img) => {
        const { src } = img;
        return img.decode().catch(() => {
          // a newer render() swapped the source, which rejects this decode
          if (img.src !== src) return;
          onFailed(src);
          img.style.visibility = 'hidden';
          img.addEventListener('load', () => (img.style.visibility = ''), { once: true });
        });
      }
    )
  );
