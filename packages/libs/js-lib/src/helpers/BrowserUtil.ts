const canWriteLocalStorage = () => {
  const test = 'test';
  try {
    localStorage.setItem(test, test);
    localStorage.removeItem(test);
    return true;
  } catch {
    return false;
  }
};

// Each test write is told to every other open tab, so a yes is kept for the page; a refused write tells nobody
let localStorageWorks = false;
export const isLocalStorageAvailable = () => (localStorageWorks ||= canWriteLocalStorage());

export const isTouchDevice = () => 'ontouchstart' in window || navigator.maxTouchPoints > 0;

export const hasDebugFlag = () => {
  return isLocalStorageAvailable()
    ? localStorage.getItem('debug') === '1' || process.env.NODE_ENV === 'development'
    : typeof navigator !== 'undefined' &&
        navigator.product === 'ReactNative' &&
        'debug' in global &&
        global.debug;
};
