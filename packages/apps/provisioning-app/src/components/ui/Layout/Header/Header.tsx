import { Link } from 'react-router-dom';
import { ROOT_PATH } from '../../../../app/App';
import { config } from '../../../../app/config';
import { t } from '../../../../helpers/i18n/dictionary';

const Header = () => {
  const isRaven = config.id === 'ravenhosting';

  return (
    <header
      className={`body-font ${
        isRaven
          ? 'relative overflow-hidden bg-gradient-to-br from-[#2A0F1F] via-[#7A1F3D] via-60% to-[#D2553A] to-[130%] text-[#FFF1E4]'
          : ''
      }`}
    >
      <div className="container relative z-10 mx-auto flex flex-row flex-wrap items-center px-5 py-3 md:flex-row md:p-5">
        <Link
          className="flex flex-row items-center gap-2"
          to={`${ROOT_PATH}${window.location.search}`}
        >
          <img
            src={config.logo}
            className={`h-10 ${isRaven ? 'rounded-[9px] ring-1 ring-white/30' : ''}`}
          />
          <p className="text-2xl tracking-wide">
            {config.brandName}
            <small className="block text-sm">{config.brandSlogan}</small>
          </p>
        </Link>
      </div>
      {isRaven ? (
        <div className="container relative mx-auto px-5 pb-8 pt-4 md:pb-10">
          {/* Clipped to the icon's cream disc, so the raven sits on the header's own gradient */}
          <img
            src={config.logo}
            alt=""
            className="pointer-events-none absolute -right-28 -top-28 h-80 max-w-none opacity-20 [clip-path:circle(32.8%)] lg:-top-44 lg:right-0 lg:h-[28rem] lg:opacity-100"
          />
          <div className="relative max-w-xl">
            <p className="text-balance text-3xl font-semibold leading-tight tracking-tight md:text-5xl">
              {t('Raven Hosting hosts Homebase identities.')}
            </p>
            <p className="mt-3 text-lg opacity-90">
              {t('Your home on the Internet. We keep everything running; only you hold the key.')}
            </p>
            <a
              href="https://homebase.id"
              target="_blank"
              rel="noreferrer noopener"
              className="mt-5 inline-block rounded-full border border-current px-4 py-2 text-sm font-medium transition-colors hover:bg-[#FFF1E4] hover:text-[#7A1F3D]"
            >
              {t('What is Homebase?')}
            </a>
          </div>
        </div>
      ) : null}
    </header>
  );
};

export default Header;
