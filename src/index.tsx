import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './app/Session';
import './styles/App.css';
import './styles/listening.css';
import './styles/actions.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
