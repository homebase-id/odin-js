// The test writes, and a browser tells every other open tab of the site about each write. So a yes is remembered for
// the life of the page. A no is tested again: a write that is refused tells nobody.
let localStorageWorks = false;

export const isLocalStorageAvailable = () => {
  if (localStorageWorks) return true;

  const test = 'test';
  try {
    localStorage.setItem(test, test);
    localStorage.removeItem(test);
    localStorageWorks = true;
  } catch {
    // No localStorage here, or it takes no writes
  }
  return localStorageWorks;
};

export const isTouchDevice = () => 'ontouchstart' in window || navigator.maxTouchPoints > 0;

export const hasDebugFlag = () => {
  return isLocalStorageAvailable()
    ? localStorage.getItem('debug') === '1' || process.env.NODE_ENV === 'development'
    : typeof navigator !== 'undefined' &&
        navigator.product === 'ReactNative' &&
        'debug' in global &&
        global.debug;
};
