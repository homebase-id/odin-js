import { type ComponentType, useEffect, useState } from 'react';
import { t } from '../helpers/i18n/dictionary';
import { useErrors } from '../hooks/errors/useErrors';

/** Not React's lazy, which never tries again after it failed. What opened it has to close it then: `onFailed` */
export const onDemand = <P extends object>(load: () => Promise<ComponentType<P>>) => {
  let Loaded: ComponentType<P> | undefined;

  const OnDemand = ({ onFailed, ...props }: P & { onFailed?: () => void }) => {
    const [Component, setComponent] = useState(() => Loaded);
    const addError = useErrors().add;

    useEffect(() => {
      if (Component) return;
      let isGone = false;
      load()
        .then((component) => {
          Loaded = component;
          setComponent(() => component);
        })
        .catch((error) => {
          console.error(error);
          if (isGone) return;
          // A page from before a release asks for a file that is gone
          addError(error, undefined, t('This could not be loaded. Reload the page and try again.'));
          onFailed?.();
        });
      return () => {
        isGone = true;
      };
    }, []);

    return Component ? <Component {...(props as unknown as P)} /> : null;
  };
  return OnDemand;
};
