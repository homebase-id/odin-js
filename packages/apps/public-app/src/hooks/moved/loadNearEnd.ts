/**
 * Loads on when a row that scrolls sideways has less than a screen left after the one in view. Only at its very end does
 * it wait for what comes, as there is nothing to scroll to before.
 */
export const loadNearEnd = async (row: HTMLElement, loadMore?: () => Promise<unknown>) => {
  const left = row.scrollWidth - row.clientWidth - Math.abs(row.scrollLeft);
  if (!loadMore || left >= row.clientWidth) return;
  const loading = loadMore();
  if (left > 8) return;
  await loading;
  await new Promise(requestAnimationFrame);
};
