import { useEffect, useState } from 'react';

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<unknown>;
}
declare global {
  interface WindowEventMap {
    beforeinstallprompt: InstallPrompt;
  }
  interface Navigator {
    standalone?: boolean;
  }
  interface Window {
    webkitAudioContext?: typeof AudioContext;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let failed = false;
export function registerSW() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  void navigator.serviceWorker
    .register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' })
    .catch(() => {
      failed = true;
      window.dispatchEvent(new Event('void:offline-failed'));
    });
}

export function useOfflineReady() {
  const [ready, setReady] = useState(false);
  const [unavailable, setUnavailable] = useState(() => failed || !('serviceWorker' in navigator));
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    let active = true;
    const failure = () => setUnavailable(true);
    window.addEventListener('void:offline-failed', failure);
    if (failed) failure();
    void navigator.serviceWorker.ready.then((registration) => {
      if (active && registration.active?.scriptURL.endsWith('/sw.js')) setReady(true);
    });
    return () => {
      active = false;
      window.removeEventListener('void:offline-failed', failure);
    };
  }, []);
  return ready ? 'Ready' : unavailable ? 'Unavailable' : 'Waiting for installation';
}

export function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  useEffect(() => {
    const up = () => setOnline(true),
      down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return online;
}

// canInstall: the browser offered an install prompt. ios: Safari has no prompt, so we explain Add to Home Screen instead.
export function useInstall() {
  const [evt, setEvt] = useState<InstallPrompt | null>(null);
  const standalone = () =>
    window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const [installed, setInstalled] = useState(standalone);
  useEffect(() => {
    const on = (e: InstallPrompt) => {
      e.preventDefault();
      setEvt(e);
    };
    const done = () => {
      setInstalled(true);
      setEvt(null);
    };
    window.addEventListener('beforeinstallprompt', on);
    window.addEventListener('appinstalled', done);
    return () => {
      window.removeEventListener('beforeinstallprompt', on);
      window.removeEventListener('appinstalled', done);
    };
  }, []);
  return {
    canInstall: !!evt,
    installed,
    ios: /iphone|ipad|ipod/i.test(navigator.userAgent) && !installed,
    install: async () => {
      if (!evt) return;
      evt.prompt();
      await evt.userChoice;
      setEvt(null);
    },
  };
}
