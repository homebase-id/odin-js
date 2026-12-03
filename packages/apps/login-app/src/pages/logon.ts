import { LoginBox } from '../components/loginBox';
import { authorize } from '../helpers/identity';

export const Logon = async () => {
  const urlParams = new URLSearchParams(window.location.search);
  const isDarkMode = urlParams.get('isDarkMode');
  urlParams.delete('isDarkMode');

  // The embedding site's choice wins over the system setting
  if (isDarkMode) document.documentElement.classList.add(isDarkMode === 'true' ? 'dark' : 'light');

  LoginBox((identity) => authorize(identity, urlParams), true);
};
