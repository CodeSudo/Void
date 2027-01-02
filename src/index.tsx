import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './app/Session';
import './styles/App.css';
import './styles/listening.css';
import './styles/actions.css';
import './styles/offline.css';
import './styles/personal.css';
import './styles/playlists.css';
import './styles/player-tools.css';
import './styles/discovery.css';
import './styles/rooms.css';
import './styles/workspace.css';
import './styles/search.css';
import './styles/listening-history.css';
import './styles/mixes.css';
import './styles/social.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
