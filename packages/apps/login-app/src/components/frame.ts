// homebase.id's logotype (light and dark versions; CSS shows the right one), the
// page's card, and a line on what this site keeps.
export const frame = (content: string, { wide = false, about = true } = {}) => `
  <header>
    <a href="https://homebase.id">
      <img class="logo on-light" src="/homebase-logotype.svg" alt="homebase.id" width="182" height="40" />
      <img class="logo on-dark" src="/homebase-logotype-negative.svg" alt="homebase.id" width="182" height="40" />
    </a>
  </header>
  <main class="card${wide ? ' wide' : ''}">${content}</main>
  <footer class="foot">Your Homebase address stays in this browser. No cookies, no tracking.${
    about ? ' <a href="/">About anon.homebase.id</a>' : ''
  }</footer>`;
