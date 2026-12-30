import { Link } from 'react-router-dom';
import { ROOT_PATH } from '../../../../app/App';
import { config } from '../../../../app/config';
import { t } from '../../../../helpers/i18n/dictionary';

const Header = () => {
  return (
    <header className="body-font">
      <div className="container mx-auto flex flex-row flex-wrap items-center px-5 py-3 md:flex-row md:p-5">
        <Link
          className="flex flex-row items-center gap-2"
          to={`${ROOT_PATH}${window.location.search}`}
        >
          <img src={config.logo} className="h-10" />
          <p className="text-2xl tracking-wide">
            {config.brandName}
            <small className="block text-sm">{config.brandSlogan}</small>
          </p>
        </Link>
      </div>
      {config.id === 'ravenhosting' ? (
        <div className="border-y bg-surface-container-high">
          <p className="container mx-auto px-5 py-3">
            <strong>{t('Raven Hosting hosts Homebase identities.')}</strong>{' '}
            {t('Your home on the Internet.')}{' '}
            {t('We keep everything running; only you hold the key.')}{' '}
            <a
              href="https://homebase.id"
              target="_blank"
              rel="noreferrer noopener"
              className="underline underline-offset-2"
            >
              {t('What is Homebase?')}
            </a>
          </p>
        </div>
      ) : null}
    </header>
  );
};

export default Header;
