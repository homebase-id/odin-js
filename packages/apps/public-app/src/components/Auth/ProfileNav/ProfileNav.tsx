import { useRef } from 'react';
import { MouseEventHandler } from 'react';
import { useState } from 'react';
import { ConnectionImage, OwnerImage, t, useDotYouClientContext } from '@homebase-id/common-app';
import { AUTO_LOGON_PARAM, useAuth } from '../../../hooks/auth/useAuth';
import { useOutsideTrigger } from '@homebase-id/common-app';
import { LoginBox } from '../LoginBox/LoginBox';
import { ApiType, DotYouClient } from '@homebase-id/js-lib/core';
import { Person, Times } from '@homebase-id/common-app/icons';
import { useSearchParams } from 'react-router-dom';

const ProfileNav = () => {
  const { logout } = useAuth();
  const dotYouClient = useDotYouClientContext();
  const isOwner = dotYouClient.isOwner();
  const isAuthenticated = dotYouClient.isAuthenticated();
  const loggedOnIdentity = dotYouClient.getLoggedInIdentity();

  const [isOpen, setIsOpen] = useState(false);

  const wrapperRef = useRef<HTMLDivElement>(null);
  useOutsideTrigger(wrapperRef, () => setIsOpen(false));

  const doLogout: MouseEventHandler = async (e) => {
    e.preventDefault();

    await logout();
    window.location.reload();
  };

  const [searchParams] = useSearchParams();
  const loadLogin = isOpen || searchParams.has(AUTO_LOGON_PARAM);

  return (
    <div className="relative h-8">
      {isOpen ? (
        <button
          key={'close'}
          aria-label={t('Close')}
          className={`inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-contrast`}
        >
          <Times className="h-5 w-5" />
        </button>
      ) : (
        <button
          key={'open'}
          className={`inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-surface-container-highest`}
          onClick={() => setIsOpen(!isOpen)}
        >
          {isAuthenticated && isOwner ? (
            <OwnerImage className="h-8 w-8 rounded-full" size="custom" />
          ) : isAuthenticated && loggedOnIdentity ? (
            <ConnectionImage
              odinId={loggedOnIdentity}
              className="h-8 w-8 rounded-full"
              size="custom"
            />
          ) : (
            <Person className="h-5 w-5" />
          )}
          <span className="sr-only">{isAuthenticated ? t('You are logged in') : t('Login')}</span>
        </button>
      )}
      <div
        className={`fixed left-0 right-0 top-[3rem] z-10 sm:left-auto sm:top-[3.5rem] ${
          isOpen ? 'sm:absolute' : 'hidden'
        }`}
        ref={wrapperRef}
      >
        <div className="min-w-[20rem] bg-surface-container-high p-8 pt-6 shadow-md">
          {isAuthenticated ? (
            <>
              <p className="mb-4">
                {isOwner ? (
                  <>{t('Logged in as the owner')}</>
                ) : (
                  <>
                    {t('Logged in with: ')}{' '}
                    <a
                      href={
                        loggedOnIdentity
                          ? new DotYouClient({
                              hostIdentity: loggedOnIdentity,
                              api: ApiType.Guest,
                            }).getRoot()
                          : undefined
                      }
                      className="underline"
                      target={'_blank'}
                      rel="noopener noreferrer"
                    >
                      {loggedOnIdentity}
                    </a>
                  </>
                )}
              </p>
              <button
                onClick={doLogout}
                className="mt-2 block w-full rounded border-0 bg-primary px-4 py-2 text-primary-contrast hover:brightness-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
              >
                {t('logout')}
              </button>
            </>
          ) : loadLogin ? (
            <LoginBox />
          ) : null}
        </div>
      </div>
    </div>
  );
};

export default ProfileNav;
