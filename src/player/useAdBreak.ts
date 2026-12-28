import { useState, useEffect, useRef } from 'react';
import { loadAds, pickAd, createAdGate, type Ad } from './ads';

// The player is mounted per user. A new request during a break replaces the pending one.
export function useAdBreak<T extends object>(uid: string, pause: () => void) {
  const [gate] = useState(() => createAdGate(`void_ad_${uid}`));
  const ads = useRef<Ad[]>([]);
  const pending = useRef<T | null>(null);
  const [ad, setAd] = useState<Ad | null>(null);
  useEffect(() => {
    let active = true;
    loadAds(`${import.meta.env.BASE_URL}ads.json`).then((config) => {
      if (!active) return;
      ads.current = config.ads;
      gate.setEvery(config.every);
    });
    return () => {
      active = false;
    };
  }, [gate]);
  function defer(request: T) {
    if (pending.current !== null) {
      pending.current = request;
      return true;
    }
    if (!gate.due() || !ads.current.length) return false;
    let last = null;
    try {
      last = sessionStorage.getItem('void_last_ad');
    } catch {
      /* storage disabled */
    }
    const next = pickAd(ads.current, last);
    if (!next) return false;
    try {
      sessionStorage.setItem('void_last_ad', next.id);
    } catch {
      /* storage disabled */
    }
    pending.current = request;
    pause();
    gate.reset();
    setAd(next);
    return true;
  }
  function finish() {
    const request = pending.current;
    pending.current = null;
    setAd(null);
    return request;
  }
  return { ad, defer, finish, countPlay: gate.bump, isOpen: () => pending.current !== null };
}
