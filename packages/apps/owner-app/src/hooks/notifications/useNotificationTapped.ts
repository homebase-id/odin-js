import { useEffect, useRef } from 'react';

// The service worker posts a message when a notification is tapped whose page is already open
export const useNotificationTapped = (onTapped: () => void) => {
  const latest = useRef(onTapped);
  latest.current = onTapped;

  useEffect(() => {
    const handleMessage = () => latest.current();
    navigator.serviceWorker?.addEventListener('message', handleMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', handleMessage);
  }, []);
};
