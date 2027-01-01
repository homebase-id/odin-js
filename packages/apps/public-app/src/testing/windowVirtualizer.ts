// Every row, as if the screen had no end
export const useWindowVirtualizer = ({ count }: { count: number }) => ({
  getTotalSize: () => 0,
  getVirtualItems: () =>
    Array.from({ length: count }, (_, index) => ({ key: index, index, start: 0 })),
  options: { scrollMargin: 0 },
  measureElement: undefined,
});
