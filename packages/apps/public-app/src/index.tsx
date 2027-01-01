import React from 'react';
import ReactDOM from 'react-dom/client';

import App from './app/App';

const root = ReactDOM.createRoot(document.querySelector('body > #root') as HTMLElement);
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
