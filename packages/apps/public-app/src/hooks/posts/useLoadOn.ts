import { useEffect, useRef } from 'react';

/** Loads on while there is too little; a request that failed, so with the same `data`, only after there was enough */
export const useLoadOn = (
  isShort: boolean,
  data: unknown,
  isFetching: boolean,
  loadMore: () => Promise<unknown>
) => {
  const askedWith = useRef<unknown>(undefined);
  useEffect(() => {
    // Another fetch under way is answered without more
    if (!isShort) askedWith.current = undefined;
    if (!isShort || isFetching || askedWith.current === data) return;
    askedWith.current = data;
    loadMore();
  }, [isShort, data, isFetching]);
};
