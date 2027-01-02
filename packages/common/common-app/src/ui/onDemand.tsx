import { type ComponentType, useEffect, useState } from 'react';
import { ErrorNotification } from './Alert/ErrorNotification';

/**
 * A component whose code is fetched when it is first drawn, such as a dialog: nothing is in its place until then. When it
 * can't be fetched there is a message, and the page stays; it is tried again when it is next opened.
 */
export const onDemand = <P extends object>(load: () => Promise<ComponentType<P>>) => {
  let Loaded: ComponentType<P> | undefined;

  const OnDemand = (props: P) => {
    const [isLoaded, setIsLoaded] = useState(!!Loaded);
    const [error, setError] = useState<unknown>();

    useEffect(() => {
      if (Loaded) return setIsLoaded(true);
      load()
        .then((component) => {
          Loaded = component;
          setIsLoaded(true);
        })
        .catch(setError);
    }, []);

    if (error) return <ErrorNotification error={error} />;
    return isLoaded && Loaded ? <Loaded {...props} /> : null;
  };
  return OnDemand;
};
