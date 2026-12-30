import { expect, test, vi } from 'vitest';
import { signupTitle } from './signupTitle';

const config = vi.hoisted(() => ({ id: '', brandName: '' }));
vi.mock('../app/config', () => ({ config }));
vi.mock('./i18n/dictionary', () => ({ t: (key: string) => key }));

test('Raven Hosting is not named again under its header', () => {
  Object.assign(config, { id: 'ravenhosting', brandName: 'Raven Hosting' });
  expect(signupTitle()).toBe('Signup');
  expect(signupTitle('eu')).toBe('Europe | Signup');
});

test('Homebase.id keeps its name in the title', () => {
  Object.assign(config, { id: 'homebase', brandName: 'Homebase.id' });
  expect(signupTitle()).toBe('Homebase.id | Signup');
  expect(signupTitle('eu')).toBe('Homebase.id Europe | Signup');
});
