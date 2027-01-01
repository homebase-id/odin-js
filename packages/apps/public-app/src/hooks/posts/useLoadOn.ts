import { useEffect } from 'react';

/** Loads on while there is too little, once for each time that `has` changes, so a failure isn't asked for again */
export const useLoadOn = (isShort: boolean, has: number, loadMore: () => Promise<unknown>) => {
  useEffect(() => {
    if (isShort) loadMore();
  }, [isShort, has]);
};
