import { config } from '../app/config';
import { t } from './i18n/dictionary';
import { Region, REGION_NAMES } from './region';

// Raven Hosting's name is already in large type in the header above it
export const signupTitle = (region?: Region | null) => {
  const brand = config.id === 'ravenhosting' ? null : config.brandName;
  const place = [brand, region && t(REGION_NAMES[region])].filter(Boolean).join(' ');

  return [place, t('Signup')].filter(Boolean).join(' | ');
};
