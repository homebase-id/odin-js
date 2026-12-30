import { config } from '../app/config';
import { t } from './i18n/dictionary';
import { Region, REGION_NAMES } from './region';

// Raven Hosting's name is already in large type in the header above it
export const signupTitle = (region?: Region | null) => {
  const place = [
    config.id === 'ravenhosting' ? '' : config.brandName,
    region ? t(REGION_NAMES[region]) : '',
  ]
    .filter(Boolean)
    .join(' ');

  return place ? `${place} | ${t('Signup')}` : t('Signup');
};
