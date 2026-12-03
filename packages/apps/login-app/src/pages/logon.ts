import { LoginBox } from '../components/loginBox';
import { authorize } from '../helpers/identity';

export const Logon = async () => {
  const urlParams = new URLSearchParams(window.location.search);
  const isDarkMode = urlParams.get('isDarkMode');
  urlParams.delete('isDarkMode');

  // The embedding site's choice wins over the system setting; a frame that doesn't say stays light
  if (isDarkMode || window.self !== window.top)
    document.documentElement.classList.add(isDarkMode === 'true' ? 'dark' : 'light');

  LoginBox((identity) => authorize(identity, urlParams), true);
};
