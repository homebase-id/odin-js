import { useEffect, useRef } from 'react';

/** Loads on while there is too little, once for each `data` of the query: when that stayed the same, it failed */
export const useLoadOn = (
  isShort: boolean,
  data: unknown,
  isFetching: boolean,
  loadMore: () => Promise<unknown>
) => {
  const askedWith = useRef<unknown>(undefined);
  useEffect(() => {
    // Another fetch under way is answered without more
    if (!isShort || isFetching || askedWith.current === data) return;
    askedWith.current = data;
    loadMore();
  }, [isShort, data, isFetching]);
};
