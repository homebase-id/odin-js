import { type RefObject, useEffect, useState } from 'react';

/** Whether an element, such as the end of a list, is in sight now that there is this `data`; false until that is seen */
export const useIsInSight = (element: RefObject<HTMLElement | null>, data: unknown) => {
  const [seenWith, setSeenWith] = useState<unknown>();
  useEffect(() => {
    if (!element.current) return;
    const observer = new IntersectionObserver(
      (entries) => setSeenWith(entries[entries.length - 1].isIntersecting ? data : undefined),
      { rootMargin: '100px' }
    );
    observer.observe(element.current);
    return () => observer.disconnect();
  }, [data]);
  return !!data && seenWith === data;
};
