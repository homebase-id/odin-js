import {
  isPartitioned,
  getIdentityFromStorage,
  removeIdentity,
  requestStorageAccess,
  storeIdentity,
  stripIdentity,
} from '../helpers/identity';
import { escapeHtml, renderFrame } from './frame';

const domainRegex = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9]{2,25}(?::\d{1,5})?$/i;
const LOADING_CLASSNAME = 'loading';
const INVALID_MESSAGE = 'Not a valid Homebase address';

const setupHtml = () => {
  renderFrame(`
      <form id="main" novalidate>
        <h1>Sign in with Homebase</h1>
        <label for="homebase-id">Your Homebase address</label>
        <div id="selectable-wrapper">
          <input class="field" type="text" name="homebase-id" list="homebase-identities" id="homebase-id" inputmode="url" autocomplete="off" aria-describedby="address-error" />
          <button type="button" id="toggle" aria-label="Saved addresses"></button>
          <ul id="homebase-identities"></ul>
        </div>
        <p id="address-error" class="error" aria-live="polite"></p>
        <button class="btn">Sign in</button>
      </form>
      <p class="or">or</p>
      <a class="btn secondary" href="https://homebase.id/sign-up" target="_blank">Sign up</a>`);
};

export const LoginBox = async (
  onSubmit: (identity: string) => void,
  allowEmptySubmit?: boolean
) => {
  setupHtml();

  const mainForm = document.getElementById('main') as HTMLFormElement;
  const dotyouInputBox: HTMLInputElement | null = document.getElementById(
    'homebase-id'
  ) as HTMLInputElement;

  const selectableWrapper = document.getElementById('selectable-wrapper') as HTMLDivElement;
  const homebaseIdentities = document.getElementById('homebase-identities') as HTMLUListElement;
  const identitiesToggle = document.getElementById('toggle') as HTMLButtonElement;

  if (
    !mainForm ||
    !dotyouInputBox ||
    !selectableWrapper ||
    !homebaseIdentities ||
    !identitiesToggle
  )
    return;

  const localDomainComplete = (domain: string) => {
    const strippedIdentity = stripIdentity(domain);
    if (strippedIdentity.split('.').length >= 2) return true;

    return false;
  };

  const errorText = document.getElementById('address-error') as HTMLParagraphElement;
  const setInvalid = (invalid: boolean) => {
    dotyouInputBox.setCustomValidity(invalid ? INVALID_MESSAGE : '');
    // Emptied first, so screen readers announce a repeated error again
    errorText.textContent = '';
    if (invalid)
      requestAnimationFrame(() => {
        if (!dotyouInputBox.validity.valid) errorText.textContent = INVALID_MESSAGE;
      });
  };

  const localDomainCheck = (domain: string) => {
    const strippedIdentity = stripIdentity(domain);
    const valid = domainRegex.test(strippedIdentity);
    setInvalid(!valid);
    return valid;
  };

  let validateTimer: number | undefined;
  const debouncedDomainValidator = () => {
    clearTimeout(validateTimer);
    validateTimer = window.setTimeout(() => {
      if (!localDomainComplete(dotyouInputBox.value)) return;
      localDomainCheck(dotyouInputBox.value);
    }, 500);
  };

  // Space and comma both act as the dot key. Kept in sync BY HAND with
  // common-app/src/helpers/domainCleaner.ts (replaceDomainSeparatorsInPlace) - this app
  // has no dependency on common-app and adding one is blocked by the auth-gated npm
  // registry. Restores the caret because assigning a changed input.value moves it to
  // the end, which made mid-string edits jump. 1:1 replacement, so the index is stable.
  const replaceSeparatorsWithDots = () => {
    const replaced = dotyouInputBox.value.replace(/[\s,]/g, '.');
    if (replaced !== dotyouInputBox.value) {
      const caret = dotyouInputBox.selectionStart;
      dotyouInputBox.value = replaced;
      if (caret !== null) dotyouInputBox.setSelectionRange(caret, caret);
    }
  };

  dotyouInputBox.addEventListener('input', debouncedDomainValidator);
  dotyouInputBox.addEventListener('keyup', replaceSeparatorsWithDots);

  const pingIdentity = async (identity: string) => {
    return await fetch(`https://${identity}/api/v2/auth/ident`)
      .then((response) => response.json())
      .then((validation) => validation?.odinId.toLowerCase() === identity)
      .catch(() => false);
  };

  // Back from the signed-in page restores this one, still loading
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) mainForm.classList.remove(LOADING_CLASSNAME);
  });

  const storagePartioned = await isPartitioned();
  console.debug('storagePartioned', storagePartioned);
  mainForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (mainForm.classList.contains(LOADING_CLASSNAME)) return;
    clearTimeout(validateTimer);

    if (dotyouInputBox.value === '' && allowEmptySubmit) {
      onSubmit('');
      return;
    }

    if (!localDomainCheck(dotyouInputBox.value)) return;
    mainForm.classList.add(LOADING_CLASSNAME);

    const strippedIdentity = stripIdentity(dotyouInputBox.value);
    if (!(await pingIdentity(strippedIdentity))) {
      mainForm.classList.remove(LOADING_CLASSNAME);
      setInvalid(true);
      return;
    }

    // If storage is partioned, try and request access to store the identity
    if (storagePartioned) await requestStorageAccess();
    storeIdentity(strippedIdentity);
    onSubmit(strippedIdentity);

    return false;
  });

  const fillIdentityFromStorage = (autoFocused?: boolean) => {
    if (dotyouInputBox.value) return;

    const previousIdentities = getIdentityFromStorage();
    setInvalid(false);

    if (previousIdentities?.length >= 1) dotyouInputBox.value = previousIdentities[0];
    if (previousIdentities?.length > 1) {
      selectableWrapper.classList.add('selectable-input');
      homebaseIdentities.innerHTML = previousIdentities
        .map(
          (identity) =>
            `<li class="option" data-identity="${escapeHtml(identity)}">${escapeHtml(identity)}<button type="button" class="remove" aria-label="Forget ${escapeHtml(identity)}"></button></li>`
        )
        .join('');

      homebaseIdentities.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();

        if (!e.target || !(e.target instanceof HTMLElement)) return;

        if (e.target.classList.contains('remove')) {
          const indentityListItem = e.target.parentElement;
          const identity = indentityListItem?.getAttribute('data-identity');
          if (!identity) return;
          removeIdentity(identity);
          indentityListItem?.remove();
          if (!homebaseIdentities.children.length)
            selectableWrapper.classList.remove('selectable-input', 'show');
        } else {
          const identity = e.target.getAttribute('data-identity');
          dotyouInputBox.value = identity || '';
          selectableWrapper.classList.remove('show');
          setInvalid(false);
        }
      });

      document.addEventListener('click', (e) => {
        if (!homebaseIdentities.contains(e.target as Node) && e.target !== dotyouInputBox)
          selectableWrapper.classList.remove('show');
      });

      identitiesToggle.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        selectableWrapper.classList.toggle('show');
      });

      dotyouInputBox.addEventListener('keyup', () => selectableWrapper.classList.remove('show'));
      dotyouInputBox.addEventListener('focus', () => selectableWrapper.classList.add('show'));
      if (autoFocused) selectableWrapper.classList.add('show');
    }
  };

  // If storage is partioned, onclick of the input box, requestAccess to fill in with a previous known identity
  if (storagePartioned) {
    dotyouInputBox.addEventListener('mousedown', (e) => {
      if (!e.target || !(e.target instanceof HTMLInputElement)) return;
      if (e.target.value) return;

      // When we attempt a prefill we don't want to focus the input box
      e.preventDefault();
      e.stopPropagation();

      requestStorageAccess().then(() => fillIdentityFromStorage());
    });
  } else fillIdentityFromStorage();
};
