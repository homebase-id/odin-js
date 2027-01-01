/** Loads on when a sideways row has less than a screen left, and waits for it only at the row's very end */
export const loadNearEnd = async (row: HTMLElement, loadMore?: () => Promise<unknown>) => {
  const left = row.scrollWidth - row.clientWidth - Math.abs(row.scrollLeft);
  if (!loadMore || left >= row.clientWidth) return;
  const loading = loadMore();
  if (left > 8) return;
  const width = row.scrollWidth;
  await loading;
  // What came is drawn a few frames later, if there was anything
  for (let frames = 0; frames < 20 && row.scrollWidth === width; frames++)
    await new Promise(requestAnimationFrame);
};
