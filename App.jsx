import { useMemo, useState, useRef, useEffect } from 'react';
import toast, { Toaster } from 'react-hot-toast';
import { db } from './src/platform/database';
import { doc, setDoc, getDoc, runTransaction, updateDoc, deleteDoc, arrayUnion, arrayRemove, collection, addDoc, deleteField, increment } from 'firebase/firestore';
import { API_BASE, APIs, MOODS, fetchLaunch, fetchJson, resolveSong } from './src/catalog/api';
import { Ic } from './src/ui/icons';
import Wave from './src/player/Wave';
import Modal, { useDialogFocus } from './src/ui/Modal';
import { audioSource, credit, preview, unavailable, playableTime, sameTrack, reorder } from './src/domain/tracks';
import { searchCatalog } from './src/catalog/catalog';
import { readList, readSetting, recentKey, rememberSearch, withoutOccurrence, writeSetting } from './src/library/library';
import useAccountLibrary from './src/account/useAccountLibrary';
import Lyrics from './src/player/Lyrics';
import Sound from './src/player/Sound';
import { fetchSyncedLyrics } from './src/player/lrc';
import { cancelFade, fadeVolume, createEq, EQ_PRESETS } from './src/player/audioFx';
import { clearResume, saveResume, loadResume, parseShareHash, shareUrl, toShareDoc, trimSong, artistIdOf, firstArtistName, imageUrl, mergeStats, statsUpdate, topOf, fmtDuration } from './src/domain/userdata';
import { useOnline } from './src/platform/pwa';
import AdBreak from './src/player/AdBreak';
import MiniPlayer from './src/player/MiniPlayer';
import QueueList from './src/player/QueueList';
import LibraryItems from './src/library/LibraryItems';
import { Appearance } from './src/ui/Appearance';
import { DailyMixes, Recap } from './src/library/Personal';
import { useGroups, GroupDialogs, playlistRef } from './src/library/Groups';
import SpotifyImport from './src/library/SpotifyImport';
import { useHandoff } from './src/player/useHandoff';
import { addYearPlay, countListen } from './src/library/listening';
import { loadAds, pickAd, createAdGate } from './src/player/ads';

// ---------- Constants ----------
const NAV = [['home', 'Home', 'home'], ['search', 'Search', 'search'], ['library', 'Library', 'music'], ['profile', 'Settings', 'user']];
const SPEEDS = [0.75, 1, 1.25, 1.5, 2];
const LANGS = ['hindi', 'english', 'punjabi', 'tamil', 'telugu', 'marathi', 'gujarati', 'bengali', 'kannada', 'malayalam', 'bhojpuri', 'haryanvi'];
const TYPE_LABEL = { song: 'Song', album: 'Album', playlist: 'Playlist', artist: 'Artist', radio_station: 'Radio', mix: 'Mix', channel: 'Channel', show: 'Podcast' };
const SLEEP = [0, 15, 30, 60];
const QUALITIES = [['96kbps', 'Low'], ['160kbps', 'Medium'], ['320kbps', 'High'], ['Premium', 'Premium']];
const SHELVES = [
  ['Top charts', 'charts', 'playlist'], ['New albums', 'newAlbums', 'album'], ['Artists to know', 'topArtists', 'artist'],
  ['Editors’ picks', 'editorial', 'playlist'], ['Fresh hits', 'fresh', 'playlist'], ['Best of the 90s', 'nineties', 'playlist'],
  ['New Hindi pop', 'hindiPop', 'album'], ['Artist radio', 'radio', 'artist'],
];
const TOAST = { style: { background: 'var(--card)', color: 'var(--ink)', border: '2px solid var(--ink)', borderRadius: '14px', boxShadow: '3px 3px 0 var(--ink)', fontWeight: 700 } };
const badgeFor = (title) => (/trending/i.test(title) ? { text: 'Trending', cls: 's-lav' } : /\bnew\b/i.test(title) ? { text: 'New', cls: 's-yellow' } : null);
// Optional fallback for lyrics if the browser blocks LRCLIB: the lyrics function in the same project as the home feed
const HOME_API = import.meta.env.VITE_HOME_API || '';
const LYRICS_PROXY = /\/home\/?$/.test(HOME_API) ? HOME_API.replace(/\/home\/?$/, '/lyrics') : '';
const fmtDate = (ms) => new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const compact = (n) => new Intl.NumberFormat('en-IN', { notation: 'compact' }).format(n);
const randomOther = (n, cur) => { if (n < 2) return 0; let r; do { r = Math.floor(Math.random() * n); } while (r === cur); return r; };
const FALLBACK = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#1a1a28"/><circle cx="5" cy="5" r="2" fill="#2c2c44"/></svg>');

// ---------- Helpers ----------
const decode = (s) => { if (typeof s !== 'string' || !s.includes('&')) return s; const t = document.createElement('textarea'); t.innerHTML = s; return t.value; };
const getImg = (i) => (Array.isArray(i) ? (i[i.length - 1]?.url || i[0]?.url) : i) || FALLBACK;
const getName = (i) => decode(i?.name || i?.title || 'Unknown');
const getDesc = (song) => decode(credit(song));
const sourceName = song => APIs[song?.source || 'saavn']?.name || '';
const trackNote = song => unavailable(song) ? 'Unavailable' : preview(song) ? 'Preview' : '';
const subtitle = song => [trackNote(song), getDesc(song) || sourceName(song)].filter(Boolean).join(' · ');
const subOf = (it, t) => (t === 'artist' ? 'Artist' : t === 'album' ? (it.year || 'Album') : (it.language || 'Playlist'));

function useAudioElement() {
  const ref = useRef(null);
  if (!ref.current) ref.current = new Audio();
  return ref;
}

export default function Player({ user, onSignOut, install, theme }) {
  const [tab, setTab] = useState('home');
  const [loading, setLoading] = useState(false);
  const { likedSongs, setLikedSongs, userPlaylists: personalLists, history, addToHistory,
    followed, setFollowed, stats, setStats } = useAccountLibrary(user);
  const rooms = useGroups(user.uid);
  const userPlaylists = useMemo(() => [...rooms.groups, ...personalLists], [rooms.groups, personalLists]);
  const [importing, setImporting] = useState(false);

  // Visual States
  const [theaterMode, setTheaterMode] = useState(false); 
  
  // Source State
  const [source, setSource] = useState('saavn');
  
  // Data
  const [searchQuery, setSearchQuery] = useState('');
  
  const [results, setResults] = useState({});
  const { songs: resSongs = [], albums: resAlbums = [], artists: resArtists = [], playlists: resPlaylists = [] } = results;
  const searchRequest = useRef(null);
  const [showLanguages, setShowLanguages] = useState(false);
  useEffect(() => () => {
    searchRequest.current?.abort();
    searchRequest.current = null;
  }, []);
  const [moodPlaylists, setMoodPlaylists] = useState([]);

  const [homeData, setHomeData] = useState({ 
    trending: [], charts: [], newAlbums: [], editorial: [], radio: [], topArtists: [], love: [], fresh: [], nineties: [], hindiPop: [] 
  });
  
  // Details & Modals
  const [selectedItem, setSelectedItem] = useState(null);
  const [catalogSongs, setCatalogSongs] = useState([]);
  const custom = selectedItem?.custom ? userPlaylists.find(p => p.id === selectedItem.id) : null;
  const detailsSongs = selectedItem?.custom ? custom?.songs || [] : selectedItem?.mix ? selectedItem.songs : catalogSongs;
  const [playlistDraft, setPlaylistDraft] = useState(null);
  const [savingPlaylist, setSavingPlaylist] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [showAddToPlaylistModal, setShowAddToPlaylistModal] = useState(false);
  const [songToAdd, setSongToAdd] = useState(null);
  const [newPlaylistName, setNewPlaylistName] = useState("");
  
  // Standard HTML5 Player Refs
  const audioRef = useAudioElement();
  const preloaderRef = useAudioElement();
  const active = useRef(true);
  
  // YouTube IFrame Player Refs
  const ytPlayerRef = useRef(null);
  const playbackRequest = useRef(0);
  const ytProgressInterval = useRef(null);
  const [ytReady, setYtReady] = useState(false);

  // Player State
  const [isPlaying, setIsPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [playError, setPlayError] = useState(false);
  const [currentSong, setCurrentSong] = useState(null);
  const [queue, setQueue] = useState([]);
  const [qIndex, setQIndex] = useState(-1);
  const [progress, setProgress] = useState(0);
  const [bufferProgress, setBufferProgress] = useState(0); 
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [quality, setQuality] = useState(() => {
    const saved = readSetting('void_quality');
    return QUALITIES.some(([key]) => key === saved) ? saved : '320kbps';
  });
  const [isShuffle, setIsShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState('none'); 

  const containerRef = useRef(null);

  const currentSongRef = useRef(null);
  useEffect(() => { currentSongRef.current = currentSong; }, [currentSong]);
  // Helpers
  const isLiked = song => likedSongs.some(s => sameTrack(s, song));
  
  const formatTime = (s) => {
    if(isNaN(s)) return "0:00";
    const min = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${min}:${sec < 10 ? '0'+sec : sec}`;
  };

  // --- YOUTUBE IFRAME INITIALIZATION ---
  const initYTPlayer = (videoId = '', start = 0) => {
    setYtReady(false);
    if (ytPlayerRef.current && typeof ytPlayerRef.current.destroy === 'function') {
      try { ytPlayerRef.current.destroy(); } catch (e) {}
    }

    ytPlayerRef.current = new window.YT.Player('hidden-yt-player', {
      height: '0', width: '0', videoId: videoId,
      playerVars: { start: Math.floor(start), 'autoplay': 1, 'controls': 0, 'origin': window.location.origin },
      events: {
        'onReady': (event) => {
          if (event.target !== ytPlayerRef.current) return;
          setYtReady(true);
          if (videoId && currentSongRef.current?.source === 'youtube' && currentSongRef.current.id === videoId) event.target.playVideo();
        },
        'onStateChange': (event) => {
          if (event.target !== ytPlayerRef.current || currentSongRef.current?.source !== 'youtube') return;
          if (event.data === window.YT.PlayerState.PLAYING) {
            setPlayError(false);
            setIsPlaying(true);
          }
          if (event.data === window.YT.PlayerState.PAUSED) { setIsPlaying(false); }
          if (event.data === window.YT.PlayerState.ENDED) { onTrackEndRef.current(); }
        },
        'onError': (event) => {
          if (event.target !== ytPlayerRef.current || currentSongRef.current?.source !== 'youtube') return;
          setPlayError(true); setIsPlaying(false); setBuffering(false);
        }
      }
    });
  };

  useEffect(() => {
    const ready = () => { if (!ytPlayerRef.current) initYTPlayer(); };
    if (!window.YT?.Player) {
      window.onYouTubeIframeAPIReady = ready;
      const src = 'https://www.youtube.com/iframe_api';
      if (!document.querySelector(`script[src="${src}"]`)) {
        const tag = document.createElement('script');
        tag.src = src;
        tag.onerror = () => tag.remove();
        document.head.appendChild(tag);
      }
    } else ready();
    return () => {
      if (window.onYouTubeIframeAPIReady === ready) delete window.onYouTubeIframeAPIReady;
      ytPlayerRef.current?.destroy?.();
      ytPlayerRef.current = null;
    };
  }, []);

  const fetchHomeFallback = async () => {
    setLoading(true);
    try {
      const results = await Promise.all([
        fetchJson(`${API_BASE}/search/songs?query=Top 50&limit=15`),
        fetchJson(`${API_BASE}/search/playlists?query=Top Charts&limit=15`),
        fetchJson(`${API_BASE}/search/albums?query=New&limit=15`),
        fetchJson(`${API_BASE}/search/playlists?query=Editors Pick&limit=15`),
        fetchJson(`${API_BASE}/search/artists?query=Best&limit=15`), 
        fetchJson(`${API_BASE}/search/artists?query=Top Artists&limit=15`),
        fetchJson(`${API_BASE}/search/playlists?query=Love&limit=15`),
        fetchJson(`${API_BASE}/search/playlists?query=Fresh Hits&limit=15`),
        fetchJson(`${API_BASE}/search/playlists?query=90s Bollywood&limit=15`),
        fetchJson(`${API_BASE}/search/albums?query=New Hindi Pop&limit=15`)
      ]);

      setHomeData({ 
        trending: results[0]?.data?.results || [], charts: results[1]?.data?.results || [], 
        newAlbums: results[2]?.data?.results || [], editorial: results[3]?.data?.results || [],
        radio: results[4]?.data?.results || [], topArtists: results[5]?.data?.results || [], 
        love: results[6]?.data?.results || [], fresh: results[7]?.data?.results || [],
        nineties: results[8]?.data?.results || [], hindiPop: results[9]?.data?.results || []
      });
    } catch(e) { console.error("Home Error", e); } 
    finally { setLoading(false); }
  };

  const changeSearch = value => {
    setSearchQuery(value);
    if (!value.trim()) {
      searchRequest.current?.abort();
      searchRequest.current = null;
      setSearched('');
      setResults({});
    }
  };

  const doSearch = async (value = searchQuery, provider = source) => {
    const term = value.trim();
    searchRequest.current?.abort();
    setSource(provider);
    setTab('search');
    changeSearch(term);
    containerRef.current?.scrollTo({ top: 0 });
    if (!term) { searchRef.current?.focus(); return; }

    setSearched(term);
    saveRecent(term);
    const controller = new AbortController();
    searchRequest.current = controller;
    setResults({ state: 'loading' });
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const data = await searchCatalog(provider, term, controller.signal, { APIs, API_BASE });
      if (searchRequest.current === controller) setResults({ ...data, state: 'ready' });
    } catch {
      if (searchRequest.current === controller) setResults({ state: 'error' });
    } finally {
      clearTimeout(timer);
    }
  };

  // --- HYBRID PLAYER LOGIC ---
  const playAudio = async (element, song) => {
    const request = playbackRequest.current;
    const current = () => active.current && request === playbackRequest.current && audioRef.current === element;
    setPlayError(false);
    setBuffering(true);
    try {
      await element.play();
      if (!current()) return;
      setBuffering(false);
      setIsPlaying(!element.paused);
      if (song && !element.paused) addToHistory(song);
    } catch (error) {
      if (!current()) return;
      setIsPlaying(false);
      setBuffering(false);
      if (error?.name !== 'AbortError') setPlayError(true);
    }
  };

  const playSong = async (list, idx, opts = {}) => {
    if (!active.current || !list?.[idx]) return;
    if (unavailable(list[idx])) return toast.error('No preview available for this track.');
    // Never queue an unplayable preview alongside selectable results.
    if (list.some(unavailable)) {
      idx = list.slice(0, idx).filter(song => !unavailable(song)).length;
      list = list.filter(song => !unavailable(song));
    }
    if (adOpen.current && !opts.afterAd) { pendingAd.current = { list, idx, opts }; return; } // an ad is on screen: remember the latest request
    if (!opts.afterAd && adDue()) { openAd({ list, idx, opts }); return; }
    const request = ++playbackRequest.current;
    setPlayError(false);
    setQueue(list); setQIndex(idx);
    const s = list[idx];
    const resumeAt = opts.resumeAt ?? (pendingLoad.current && sameTrack(s, currentSongRef.current) ? pendingSeek.current : 0);
    pendingLoad.current = false; pendingSeek.current = 0;
    if (opts.resumeAt != null || !sameTrack(s, currentSongRef.current)) {
      setProgress(resumeAt); setBufferProgress(0); setDuration(playableTime(s));
    }
    setCurrentSong(s);

    if (s.source === 'youtube') {
      audioRef.current.pause();
      if (!window.YT?.Player) {
        setIsPlaying(false); setPlayError(true);
        return;
      }
      addToHistory(s);
      if (ytReady && ytPlayerRef.current && typeof ytPlayerRef.current.loadVideoById === 'function') {
        ytPlayerRef.current.loadVideoById(resumeAt > 0 ? { videoId: s.id, startSeconds: resumeAt } : s.id);
        ytPlayerRef.current.playVideo();
      } else { initYTPlayer(s.id, resumeAt); }
      return; 
    }
    
    if (ytPlayerRef.current && typeof ytPlayerRef.current.pauseVideo === 'function') {
      ytPlayerRef.current.pauseVideo();
    }
    
    let url = "";

    if (s.source === 'soundcloud') {
        const toastId = toast.loading("Loading SoundCloud Stream...");
        try {
            url = await APIs.soundcloud.getStreamUrl(s.id);
            toast.dismiss(toastId);
            if (request !== playbackRequest.current) return;
            if (!url) throw new Error("No stream found");
        } catch (e) {
            toast.dismiss(toastId);
            if (request !== playbackRequest.current) return;
            audioRef.current.pause(); setPlayError(true); setIsPlaying(false);
            toast.error('SoundCloud could not play this track.');
            return;
        }
    } 
    else url = audioSource(s, quality)?.url;

    if(url) {
        // crossfade: the playing element keeps fading out while the other one takes over
        const fadeFrom = opts.fade && !audioRef.current.paused && audioRef.current.getAttribute('src') ? swapForCrossfade() : null;
        ensureElement(s);
        const el = audioRef.current;
        if (fadeFrom || el.src !== url || el.error) {
          el.src = url;
          el.volume = fadeFrom ? 0 : volumeRef.current;
        }
        if (opts.resumeAt != null || resumeAt > 0) seekWhenReady(el, resumeAt);
        playAudio(el, s);
        if (fadeFrom) startFades(fadeFrom, el);
    } else {
      audioRef.current.pause(); setPlayError(true); setIsPlaying(false);
      toast.error("Audio unavailable");
    }
  };

  const handleQualityChange = next => {
    setQuality(next);
    writeSetting('void_quality', next);
    if (!currentSong || pendingLoad.current || (currentSong.source && currentSong.source !== 'saavn')) return;
    const source = audioSource(currentSong, next);
    if (!source) return;
    if (next !== 'Premium' && source.quality !== next) {
      toast('That quality isn’t available for this song. Using the best available version.');
    }
    const element = audioRef.current;
    if (element.src === source.url || element.getAttribute('src') === source.url) return;
    const resume = !element.paused;
    const at = element.currentTime;
    ++playbackRequest.current;
    element.src = source.url;
    setBufferProgress(0);
    if (at > 0) seekWhenReady(element, at);
    if (resume) playAudio(element);
  };

  const togglePlay = () => {
    if (!currentSong || adOpen.current) return; // keys and media buttons do nothing while an ad is showing
    if ((pendingLoad.current || playError) && currentSong) { playSong(queue, qIndex); return; } // restored from last visit: load it now
    if (currentSong?.source === 'youtube') {
      if (isPlaying) ytPlayerRef.current?.pauseVideo();
      else ytPlayerRef.current?.playVideo();
    } else {
      if (audioRef.current.paused) playAudio(audioRef.current);
      else { audioRef.current.pause(); setIsPlaying(false); }
    }
  };

  const toggleRepeat = () => {
    setRepeatMode(prev => prev === 'none' ? 'all' : prev === 'all' ? 'one' : 'none');
    toast(repeatMode === 'none' ? 'Repeat All' : repeatMode === 'all' ? 'Repeat One' : 'Repeat Off');
  };

  const toggleShuffle = () => {
    setIsShuffle(!isShuffle);
    toast(!isShuffle ? 'Shuffle On' : 'Shuffle Off');
  };

  const moveInQueue = (from, to) => {
    const next = reorder(queue, qIndex, from, to);
    setQueue(next.queue);
    setQIndex(next.index);
  };

  const removeFromQueue = idx => {
    const next = queue.filter((_, i) => i !== idx);
    if (idx !== qIndex) {
      setQueue(next);
      if (idx < qIndex) setQIndex(qIndex - 1);
      return;
    }
    ++playbackRequest.current;
    audioRef.current.pause();
    altAudioRef.current.pause();
    ytPlayerRef.current?.pauseVideo?.();
    setProgress(0); setBufferProgress(0); setIsPlaying(false);
    const at = Math.min(idx, next.length - 1);
    setQueue(next); setQIndex(at);
    pendingLoad.current = false; pendingSeek.current = 0;
    if (!next.length) {
      setCurrentSong(null); setTheaterMode(false); setPop(false); setDuration(0);
      clearResume(user?.uid);
    } else if (isPlaying) {
      playSong(next, at);
    } else {
      pendingLoad.current = true;
      setPlayError(false); setCurrentSong(next[at]); setDuration(playableTime(next[at]));
    }
  };

  const pendingLikes = useRef(new Set());
  const toggleLike = async (item) => {
    const key = (item.source || 'saavn') + ':' + item.id;
    if (pendingLikes.current.has(key)) return;
    pendingLikes.current.add(key);
    const previous = likedSongs.find(song => sameTrack(song, item));
    const saved = previous || trimSong(item);
    const remove = songs => songs.filter(song => !sameTrack(song, saved));
    const add = songs => songs.some(song => sameTrack(song, saved)) ? songs : [...songs, saved];
    setLikedSongs(previous ? remove : add);
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        likedSongs: previous ? arrayRemove(saved) : arrayUnion(saved),
      });
      if (active.current) toast.success(previous ? 'Removed from liked songs' : 'Added to liked songs');
    } catch {
      if (active.current) {
        setLikedSongs(previous ? add : remove);
        toast.error('Couldn’t update liked songs. Please try again.');
      }
    } finally {
      pendingLikes.current.delete(key);
    }
  };

  const openNewPlaylist = (songs, fromQueue = false, collaborative = false, initialName = '') => {
    setNewPlaylistName(initialName);
    setPlaylistDraft({ songs: songs.map(trimSong), fromQueue, collaborative });
  };

  const createPlaylist = async () => {
    const name = newPlaylistName.trim();
    if (!playlistDraft || !name || savingPlaylist) return;
    setSavingPlaylist(true);
    try {
      if (playlistDraft.collaborative) await rooms.create(name, playlistDraft.songs);
      else await addDoc(collection(db, 'users', user.uid, 'playlists'), { name, songs: playlistDraft.songs });
      if (!active.current) return;
      setPlaylistDraft(null);
      setLibraryQuery('');
      toast.success(playlistDraft.fromQueue ? 'Queue saved to your library' : 'Playlist created');
    } catch {
      toast.error('Couldn’t create the playlist. Please try again.');
    } finally { setSavingPlaylist(false); }
  };

  const addToPlaylist = async (playlistId) => {
    if (!songToAdd || savingPlaylist) return;
    const target = userPlaylists.find(p => p.id === playlistId);
    if (!target) return;
    if (target.groupId && target.songs.length >= 200) return toast.error('This playlist already has 200 songs.');
    if (target.songs?.some(song => sameTrack(song, songToAdd))) {
      toast('Already in this playlist');
      return;
    }
    setSavingPlaylist(true);
    try {
        const ref = playlistRef(user.uid, target);
        const clean = trimSong(songToAdd);
        await updateDoc(ref, { songs: arrayUnion(clean) });
        toast.success("Added to Playlist"); setShowAddToPlaylistModal(false);
    } catch { toast.error('Couldn’t add the song. Please try again.'); }
    finally { setSavingPlaylist(false); }
  };

  const handleCardClick = async (item, type) => {
    const itemType = type || item.type;
    if (itemType === 'artist') return openArtist({ id: item.id, name: getName(item), image: item.image });
    if (itemType === 'song') { playSong([item], 0); }
    else if (itemType === 'playlist_custom') {
      setSelectedItem({ ...item, custom: true }); setTab('details');
    }
    else if (itemType === 'mood') {
        setLoading(true); setTab('mood'); setSelectedItem(item);
        try {
            const res = await fetch(`${API_BASE}/search/playlists?query=${encodeURIComponent(item.query)}`).then(r=>r.json());
            setMoodPlaylists(res?.data?.results || []);
        } catch(e) { console.error(e); } finally { setLoading(false); }
    }
    else {
      setSelectedItem(item); setTab('details'); setLoading(true); setCatalogSongs([]);
      try {
        let endpoint = itemType === 'album' ? `${API_BASE}/albums?id=${item.id}` : itemType === 'artist' ? `${API_BASE}/artists?id=${item.id}` : `${API_BASE}/playlists?id=${item.id}`;
        const res = await fetch(endpoint).then(r=>r.json());
        if(res.success) setCatalogSongs(res.data.songs || res.data.topSongs || []);
      } catch(e) { console.error(e); } finally { setLoading(false); }
    }
  };

  const onTrackEndRef = useRef(() => {});
  useEffect(() => {
    onTrackEndRef.current = () => {
      flushListen(true);
      if(repeatMode === 'one') { 
        if(currentSong?.source === 'youtube') ytPlayerRef.current?.seekTo(0);
        else { audioRef.current.currentTime = 0; playAudio(audioRef.current); }
      }
      else if (isShuffle && queue.length > 1) { playSong(queue, randomOther(queue.length, qIndex)); }
      else if(qIndex < queue.length - 1) { playSong(queue, qIndex + 1); }
      else if(repeatMode === 'all') { playSong(queue, 0); }
      else { setIsPlaying(false); }
    };
  }, [queue, qIndex, repeatMode, isShuffle, currentSong, quality, ytReady]);

  useEffect(() => {
    if (qIndex >= 0 && qIndex < queue.length - 1) {
      const nextSong = queue[qIndex + 1];
      if (nextSong.source !== 'youtube' && nextSong.source !== 'soundcloud') {
        const nextUrl = audioSource(nextSong, quality)?.url;
        if (nextUrl) { preloaderRef.current.src = nextUrl; preloaderRef.current.preload = 'auto'; }
      }
    }
  }, [qIndex, queue, quality]);


  useEffect(() => {
    if (isPlaying && currentSong?.source === 'youtube') {
      ytProgressInterval.current = setInterval(() => {
        if (ytPlayerRef.current && typeof ytPlayerRef.current.getCurrentTime === 'function') {
          const dur = ytPlayerRef.current.getDuration() || 0;
          setProgress(ytPlayerRef.current.getCurrentTime()); setDuration(dur);
          setBufferProgress((ytPlayerRef.current.getVideoLoadedFraction() || 0) * dur); 
        }
      }, 1000);
    } else { clearInterval(ytProgressInterval.current); }
    return () => clearInterval(ytProgressInterval.current);
  }, [isPlaying, currentSong]);

  useEffect(() => {
    const handleKey = (e) => {
        if (document.querySelector('.modal') || ['INPUT','SELECT','TEXTAREA','BUTTON','A'].includes(e.target.tagName) || e.target.isContentEditable) return;
        if(e.code==='Space') { e.preventDefault(); togglePlay(); }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isPlaying, currentSong, queue, qIndex, playError]);

  useEffect(() => {
    if ('mediaSession' in navigator && currentSong) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: getName(currentSong), artist: getDesc(currentSong),
        artwork: [{ src: getImg(currentSong.image), sizes: '512x512', type: 'image/jpeg' }]
      });
      navigator.mediaSession.setActionHandler('play', togglePlay);
      navigator.mediaSession.setActionHandler('pause', togglePlay);
      navigator.mediaSession.setActionHandler('previoustrack', () => playSong(queue, qIndex - 1));
      navigator.mediaSession.setActionHandler('nexttrack', () => playSong(queue, qIndex + 1));
      return () => {
        navigator.mediaSession.metadata = null;
        for (const action of ['play', 'pause', 'previoustrack', 'nexttrack']) navigator.mediaSession.setActionHandler(action, null);
      };
    }
  }, [currentSong, isPlaying, queue, qIndex, playError]);

  useEffect(() => { document.title = currentSong ? `${getName(currentSong)} • Void` : "Void Music"; }, [currentSong]);


  // ───────── Void: new state, effects and actions ─────────
  const [libTab, setLibTab] = useState('playlists');
  const [libraryQuery, setLibraryQuery] = useState('');
  const [panel, setPanel] = useState('queue');
  const [pop, setPop] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [muted, setMuted] = useState(false);
  const [sleepMin, setSleepMin] = useState(0);
  const [searched, setSearched] = useState('');
  const [recent, setRecent] = useState(() =>
    readList(recentKey(user.uid), term => typeof term === 'string' && !!term.trim()).slice(0, 8));
  const lyricsFor = useRef(null);
  const searchRef = useRef(null);
  const lastMain = useRef('home');
  const keysRef = useRef(() => {});
  const [launch, setLaunch] = useState([]);
  const [launchErr, setLaunchErr] = useState('');
  const [launchBusy, setLaunchBusy] = useState(false);
  const [langs, setLangs] = useState(() => {
    const saved = readList('void_langs', item => LANGS.includes(item));
    return saved.length ? saved : ['hindi', 'english'];
  });

  const saveRecent = term => setRecent(prev => rememberSearch(prev, term));
  useEffect(() => {
    writeSetting(recentKey(user.uid), recent.length ? JSON.stringify(recent) : null);
  }, [recent, user.uid]);

  useEffect(() => {
    if (['home', 'search', 'library', 'profile'].includes(tab)) lastMain.current = tab;
    containerRef.current?.scrollTo({ top: 0 });
  }, [tab, selectedItem?.id]);


  // Sleep timer
  useEffect(() => {
    if (!sleepMin) return;
    const t = setTimeout(() => {
      audioRef.current.pause(); ytPlayerRef.current?.pauseVideo?.();
      setIsPlaying(false); setSleepMin(0); toast('Sleep timer ended. Playback paused.');
    }, sleepMin * 60000);
    return () => clearTimeout(t);
  }, [sleepMin]);

  const applySleep = (m) => { setSleepMin(m); toast(m ? `Playback pauses in ${m} min` : 'Sleep timer off'); };
  const applySpeed = (s) => {
    setSpeed(s); audioRef.current.playbackRate = s; audioRef.current.defaultPlaybackRate = s;
    ytPlayerRef.current?.setPlaybackRate?.(s);
  };
  const toggleMute = () => {
    const m = !muted; setMuted(m); audioRef.current.muted = m;
    const y = ytPlayerRef.current; if (y?.mute) (m ? y.mute() : y.unMute());
  };
  const changeVol = (v) => {
    setVolume(v); audioRef.current.volume = v; ytPlayerRef.current?.setVolume?.(v * 100);
    if (muted && v > 0) toggleMute();
  };
  const seekTo = (t) => {
    if (pendingLoad.current) { pendingSeek.current = t; setProgress(t); handoff.schedule(); return; }
    if (currentSong?.source === 'youtube') ytPlayerRef.current?.seekTo(t, true); else audioRef.current.currentTime = t;
    setProgress(t);
    handoff.schedule();
  };

  // Lyrics + queue panel (Now Playing)
  const openPanel = (p) => { setTheaterMode(true); setPanel(p); setPop(true); if (p === 'lyrics') loadLyrics(currentSong); };
  useEffect(() => { if (panel === 'lyrics' && theaterMode) openPanel('lyrics'); }, [currentSong?.id]);

  // Queue + playlist actions
  const playNext = (s) => {
    if (!currentSong) return playSong([s], 0);
    const q = [...queue]; q.splice(qIndex + 1, 0, s); setQueue(q); toast.success('Plays next');
  };
  const addToQueue = (s) => {
    if (!currentSong) return playSong([s], 0);
    setQueue([...queue, s]); toast.success('Added to queue');
  };
  const playShuffled = list => {
    const playable = list.filter(song => !unavailable(song));
    for (let i = playable.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [playable[i], playable[j]] = [playable[j], playable[i]];
    }
    if (playable.length) playSong(playable, 0);
    else toast.error('No playable tracks in this list.');
  };
  const deletePlaylist = async pl => {
    if (savingPlaylist) return;
    setSavingPlaylist(true);
    try {
      await deleteDoc(playlistRef(user.uid, pl));
      setDeleteTarget(null); setLibraryQuery('');
      toast.success('Playlist deleted'); setSelectedItem(null); setLibTab('playlists'); setTab('library');
    } catch { toast.error('Couldn’t delete the playlist'); }
    finally { setSavingPlaylist(false); }
  };
  const removeFromPlaylist = async (song, index) => {
    if (!custom || savingPlaylist) return;
    const ref = playlistRef(user.uid, custom);
    setSavingPlaylist(true);
    try {
      // arrayRemove would remove every identical entry from a saved queue.
      const removed = await runTransaction(db, async transaction => {
        const snapshot = await transaction.get(ref);
        const songs = withoutOccurrence(snapshot.data()?.songs, index, song);
        if (!songs) return false;
        transaction.update(ref, { songs });
        return true;
      });
      if (removed) toast.success('Removed from playlist');
      else toast('The playlist changed. Check the song and try again.');
    } catch { toast.error('Couldn’t remove the song'); }
    finally { setSavingPlaylist(false); }
  };

  // ───────── Playback engine: resume, crossfade, equalizer ─────────
  const latest = useRef({});
  latest.current = { uid: user?.uid, queue, qIndex, repeatMode, isShuffle, volume, song: currentSong, isPlaying };
  const volumeRef = useRef(1); volumeRef.current = volume;
  const altAudioRef = useAudioElement();
  const detachMap = useRef(new WeakMap());
  const eqRef = useRef({ on: false, ok: undefined, engine: null });
  const pendingLoad = useRef(false);
  const pendingSeek = useRef(0);
  const loadingSeek = useRef(null);
  const restoredFor = useRef(null);
  const crossRef = useRef({ secs: 0, busy: false, trigger: () => {} });
  const [eqSupported, setEqSupported] = useState(undefined);
  const [sound, setSound] = useState(() => {
    const flat = { crossfade: 0, eq: { on: false, gains: EQ_PRESETS.Flat } };
    try {
      const v = JSON.parse(readSetting('void_sound') || '{}');
      return { crossfade: [0, 3, 6, 9, 12].includes(v.crossfade) ? v.crossfade : 0, eq: { on: false, gains: Array.isArray(v.gains) && v.gains.length === 5 ? v.gains.map((g) => Math.max(-12, Math.min(12, +g || 0))) : EQ_PRESETS.Flat } };
    } catch { return flat; }
  });
  useEffect(() => { writeSetting('void_sound', JSON.stringify({ crossfade: sound.crossfade, gains: sound.eq.gains })); }, [sound.crossfade, sound.eq.gains]);

  const seekWhenReady = (element, seconds) => {
    const request = playbackRequest.current;
    loadingSeek.current = { request, seconds };
    const seek = () => {
      if (request !== playbackRequest.current || element !== audioRef.current) return;
      loadingSeek.current = null;
      try { element.currentTime = seconds; } catch { /* stream cannot seek */ }
    };
    if (element.readyState >= 1) seek();
    else element.addEventListener('loadedmetadata', seek, { once: true });
  };

  // Both audio elements get the same listeners; only the one in audioRef.current is "live"
  const wireAudio = (a) => {
    const live = () => a === audioRef.current;
    const onTime = () => {
      if (!live() || pendingLoad.current || !latest.current.song || latest.current.song.source === 'youtube') return;
      setProgress(a.currentTime);
      if (Number.isFinite(a.duration)) setDuration(a.duration);
      if (a.buffered.length > 0) setBufferProgress(a.buffered.end(a.buffered.length - 1));
      const c = crossRef.current;
      if (c.secs > 0 && !c.busy && !a.paused && Number.isFinite(a.duration) && a.duration > c.secs * 2 && a.duration - a.currentTime <= c.secs) { c.busy = true; c.trigger(); }
    };
    const evts = {
      loadedmetadata: () => {
        const track = latest.current.song;
        const seconds = a.duration;
        if (!live() || pendingLoad.current || !preview(track) || !Number.isFinite(seconds) || seconds <= 0) return;
        if (!track.downloadUrl.some(item => item.url === a.currentSrc || item.url === a.src)) return;
        const remember = song => sameTrack(song, track) ? { ...song, previewDuration: seconds } : song;
        setDuration(seconds);
        setCurrentSong(remember);
        setQueue(items => items.map(remember));
      },
      timeupdate: onTime,
      ended: () => { if (live()) onTrackEndRef.current(); },
      waiting: () => { if (live()) setBuffering(true); },
      playing: () => { if (live()) setBuffering(false); },
      canplay: () => { if (live()) setBuffering(false); },
      error: () => {
        if (!live() || !a.getAttribute('src')) return;
        setBuffering(false);
        if (a.__bound) { eqBlocked(); return; }       // the equalizer needs CORS; fall back to plain playback
        setPlayError(true); setIsPlaying(false);
      },
    };
    Object.entries(evts).forEach(([e, f]) => a.addEventListener(e, f));
    return () => Object.entries(evts).forEach(([e, f]) => a.removeEventListener(e, f));
  };
  useEffect(() => {
    [audioRef.current, altAudioRef.current].forEach((el) => detachMap.current.set(el, wireAudio(el)));
    return () => [audioRef.current, altAudioRef.current].forEach((el) => detachMap.current.get(el)?.());
  }, []);

  const makeElement = (bound, from) => {
    const el = new Audio();
    el.preload = 'auto';
    if (bound) el.crossOrigin = 'anonymous'; // must be set before loading, or the browser silences a bound element
    if (from) { el.muted = from.muted; el.defaultPlaybackRate = from.defaultPlaybackRate; el.playbackRate = from.playbackRate; }
    el.volume = volumeRef.current;
    detachMap.current.set(el, wireAudio(el));
    if (bound) { eqRef.current.engine.bind(el); el.__bound = true; }
    return el;
  };
  const retire = (el) => {
    cancelFade(el);
    detachMap.current.get(el)?.(); detachMap.current.delete(el);
    try { el.pause(); el.removeAttribute('src'); el.load(); } catch { /* already gone */ }
  };
  const wantsEq = (song) => eqRef.current.on && eqRef.current.ok !== false && (!song.source || song.source === 'saavn');
  // The active element must be the right kind for this song: bound to the equalizer, or plain
  const ensureElement = (song) => {
    const cur = audioRef.current, want = wantsEq(song);
    if (!!cur.__bound === want) return;
    audioRef.current = makeElement(want, cur);
    retire(cur);
  };
  const reloadCurrent = (song, forcePlay) => {
    const el = audioRef.current, src = el.getAttribute('src');
    if (!src || !!el.__bound === wantsEq(song)) return;
    const t = el.currentTime, was = forcePlay ?? !el.paused;
    ensureElement(song);
    const next = audioRef.current;
    next.src = src;
    if (t > 1) seekWhenReady(next, t);
    if (was) playAudio(next);
  };
  const setEqOn = (on) => {
    const E = eqRef.current;
    if (on) { E.engine = E.engine || createEq(); E.engine.resume(); E.engine.setGains(sound.eq.gains); setEqSupported(undefined); }
    E.on = on;
    setSound((x) => ({ ...x, eq: { ...x.eq, on } }));
    const song = currentSongRef.current;
    if (song && song.source !== 'youtube') reloadCurrent(song);
  };
  const eqBlocked = () => {
    const E = eqRef.current; E.ok = false; E.on = false;
    setSound((x) => ({ ...x, eq: { ...x.eq, on: false } })); setEqSupported(false);
    toast.error('The equalizer can’t be used with this audio, so it’s been turned off.');
    const song = currentSongRef.current;
    if (song) reloadCurrent(song, latest.current.isPlaying);
  };
  useEffect(() => { const E = eqRef.current; if (E.engine) E.engine.setGains(sound.eq.on ? sound.eq.gains : EQ_PRESETS.Flat); }, [sound.eq.gains, sound.eq.on]);

  const swapForCrossfade = () => {
    const out = audioRef.current, inc = altAudioRef.current;
    inc.pause(); inc.muted = out.muted; inc.defaultPlaybackRate = out.defaultPlaybackRate; inc.playbackRate = out.playbackRate;
    audioRef.current = inc; altAudioRef.current = out;
    return out;
  };
  const startFades = (out, inc) => {
    const ms = crossRef.current.secs * 1000;
    fadeVolume(inc, volumeRef.current, ms, null, { shape: 'in' });
    fadeVolume(out, 0, ms, () => { out.pause(); out.volume = volumeRef.current; }, { shape: 'out' });
  };
  crossRef.current.secs = sound.crossfade;
  crossRef.current.trigger = () => {
    const { queue: q, qIndex: i, repeatMode: rm, isShuffle: sh } = latest.current;
    const n = rm === 'one' ? null : sh ? randomOther(q.length, i) : i < q.length - 1 ? i + 1 : rm === 'all' ? 0 : null;
    const next = n == null ? null : q[n];
    if (next && next.source !== 'youtube' && next.source !== 'soundcloud' && Array.isArray(next.downloadUrl) && next.downloadUrl.length) playSong(q, n, { fade: true });
  };
  useEffect(() => { crossRef.current.busy = false; }, [currentSong?.id]);

  // Where you left off: saved on the device, restored paused after sign-in
  const playbackSnapshot = () => {
    const state = latest.current;
    const position = pendingLoad.current ? pendingSeek.current
      : loadingSeek.current?.request === playbackRequest.current ? loadingSeek.current.seconds
      : state.song?.source === 'youtube' ? ytPlayerRef.current?.getCurrentTime?.() || 0 : audioRef.current.currentTime || 0;
    return { ...state, position };
  };
  const persist = () => {
    const state = playbackSnapshot();
    if (state.uid && state.song) saveResume(state.uid, state);
  };
  const handoff = useHandoff({
    uid: user.uid, queue, qIndex, isPlaying, repeatMode, isShuffle, snapshot: playbackSnapshot,
    pause: () => {
      ++playbackRequest.current;
      audioRef.current.pause();
      altAudioRef.current.pause();
      ytPlayerRef.current?.pauseVideo?.();
      setIsPlaying(false);
      toast('Playback moved to another device.');
    },
    resume: remote => {
      setRepeatMode(remote.repeatMode);
      setIsShuffle(remote.isShuffle);
      playSong(remote.queue, remote.qIndex, { resumeAt: remote.position });
    },
  });
  useEffect(() => { persist(); }, [queue, qIndex, volume, repeatMode, isShuffle]);
  useEffect(() => {
    const tick = setInterval(() => { if (latest.current.isPlaying) persist(); }, 5000);
    const hide = () => { if (document.hidden) persist(); };
    document.addEventListener('visibilitychange', hide); window.addEventListener('pagehide', persist);
    return () => { clearInterval(tick); document.removeEventListener('visibilitychange', hide); window.removeEventListener('pagehide', persist); };
  }, []);
  useEffect(() => {
    if (!user || restoredFor.current === user.uid) return;
    restoredFor.current = user.uid;
    if (currentSongRef.current) return;
    const r = loadResume(user.uid);
    if (!r) return;
    const song = r.queue[r.qIndex];
    setQueue(r.queue); setQIndex(r.qIndex); setCurrentSong(song); setProgress(r.position); setDuration(playableTime(song));
    setRepeatMode(r.repeatMode); setIsShuffle(r.isShuffle); setVolume(r.volume); audioRef.current.volume = r.volume;
    pendingLoad.current = true; pendingSeek.current = r.position;   // nothing is loaded until you press play
  }, [user?.uid]);

  // ───────── Synced lyrics ─────────
  const [lyricsData, setLyricsData] = useState({ status: 'loading' });
  const lyricsCache = useRef(new Map());
  const loadLyrics = async (song) => {
    if (!song || lyricsFor.current === song.id) return;
    lyricsFor.current = song.id;
    const id = song.id, stale = () => lyricsFor.current !== id;
    if (lyricsCache.current.has(id)) { setLyricsData(lyricsCache.current.get(id)); return; }
    setLyricsData({ status: 'loading' });
    let found = null, failed = false;
    try { found = await fetchSyncedLyrics({ name: getName(song), artist: getDesc(song), duration: song.duration }, { proxy: LYRICS_PROXY }); } catch { failed = true; }
    if (stale()) return;
    let out;
    if (found?.synced) out = { status: 'synced', lines: found.synced };
    else {
      let plain = found?.plain || '';
      if (!plain && (!song.source || song.source === 'saavn')) {
        try {
          const r = await fetch(`${API_BASE}/lyrics?id=${song.id}`).then((x) => x.json());
          plain = r?.data?.lyrics?.replace(/<br\s*\/?>/g, '\n') || ''; failed = false;
        } catch { /* keep the earlier outcome */ }
      }
      if (stale()) return;
      out = plain ? { status: 'plain', plain } : failed ? { status: 'error' } : { status: 'none' };
    }
    if (out.status !== 'error') lyricsCache.current.set(id, out);
    setLyricsData(out);
  };

  // ───────── Artists, follows and listening stats ─────────
  const [artist, setArtist] = useState(null);
  const isFollowing = (id) => followed.some((a) => String(a.id) === String(id));
  const openArtist = async (ref) => {
    setTab('artist');
    setArtist({ status: 'loading', id: ref.id, name: ref.name, image: ref.image });
    try {
      let id = ref.id;
      if (!id) { const r = await fetchJson(`${API_BASE}/search/artists?query=${encodeURIComponent(ref.name)}`, 10000); id = r?.data?.results?.[0]?.id; }
      if (!id) throw new Error('not found');
      const r = await fetchJson(`${API_BASE}/artists?id=${id}`, 12000);
      if (!r?.success || !r.data) throw new Error('no data');
      const d = r.data;
      setArtist({ status: 'ready', id: String(d.id || id), name: d.name || ref.name, image: d.image || ref.image, followers: +d.followerCount || +d.fanCount || 0, verified: !!d.isVerified,
        songs: d.topSongs || [], albums: d.topAlbums || [], singles: d.singles || [], similar: d.similarArtists || [] });
    } catch { setArtist((a) => ({ ...(a || {}), status: 'error', id: ref.id, name: ref.name, image: ref.image })); }
  };
  const openArtistOf = (song) => { const id = artistIdOf(song), name = firstArtistName(song); if (id || name) openArtist({ id, name, image: null }); };
  const toggleFollow = async (a) => {
    if (!user) return;
    const ref = doc(db, 'users', user.uid), before = followed;
    try {
      if (isFollowing(a.id)) {
        const cur = followed.find((x) => String(x.id) === String(a.id));
        setFollowed(followed.filter((x) => String(x.id) !== String(a.id)));
        await updateDoc(ref, { followedArtists: arrayRemove(cur) }); toast(`Unfollowed ${decode(a.name)}`);
      } else {
        const entry = { id: String(a.id), name: a.name, image: imageUrl(a.image) };
        setFollowed([...followed, entry]);
        await updateDoc(ref, { followedArtists: arrayUnion(entry) }); toast.success(`Following ${decode(a.name)}`);
      }
    } catch { setFollowed(before); toast.error('Couldn’t update your follows. Try again.'); }
  };

  // Count playback while the player is running and ready. Flush partial minutes on pauses without counting another play.
  const listen = useRef({});
  const yearWrites = useRef(Promise.resolve());
  const statsRef = useRef(stats);
  statsRef.current = stats;
  const recordListen = event => {
    if (!event) return;
    const { song, seconds, date, countPlay } = event;
    const ref = doc(db, 'users', user.uid, 'years', String(date.getFullYear()));
    // Serialize this device's checkpoints. Transactions also preserve other devices' plays.
    yearWrites.current = yearWrites.current.then(() => runTransaction(db, async tx => {
      const previous = await tx.get(ref);
      tx.set(ref, addYearPlay(previous.data(), song, seconds, date, countPlay));
    })).catch(() => {
      if (active.current) toast.error('Couldn’t sync your recap.', { id: 'recap-sync' });
    });
    const updates = countPlay
      ? statsUpdate(statsRef.current, song, seconds, { increment, deleteField }, date.getTime())
      : { 'stats.seconds': increment(seconds) };
    updateDoc(doc(db, 'users', user.uid), updates).catch(() => {});
    if (countPlay) adGate.current?.bump();
    if (active.current) setStats(prev => countPlay || !prev
      ? mergeStats(prev, song, seconds, date.getTime()) : { ...prev, seconds: prev.seconds + seconds });
  };
  const flushListen = (end = false) => {
    const state = listen.current;
    if (state.song) recordListen(countListen(state, state.song, 0, state.started, true));
    if (end) listen.current = {};
  };
  useEffect(() => () => flushListen(true), [currentSong?.source, currentSong?.id]);
  useEffect(() => {
    if (!isPlaying || buffering || playError) { flushListen(); return; }
    const timer = setInterval(() => {
      const date = new Date();
      const started = listen.current.started;
      if (started && started.getFullYear() !== date.getFullYear()) flushListen(true);
      recordListen(countListen(listen.current, latest.current.song, 1, date));
    }, 1000);
    return () => clearInterval(timer);
  }, [isPlaying, buffering, playError, currentSong?.id, currentSong?.source]);
  useEffect(() => {
    const save = () => flushListen();
    window.addEventListener('pagehide', save);
    return () => window.removeEventListener('pagehide', save);
  }, []);

  // ───────── Sharing playlists ─────────
  const pendingShare = useRef(parseShareHash(window.location.hash));
  const [sharing, setSharing] = useState(false);
  const [shareModal, setShareModal] = useState(null);
  const sharePlaylist = async (pl) => {
    if (sharing) return;
    setSharing(true);
    try {
      const fresh = userPlaylists.find((p) => p.id === pl.id) || pl;
      const data = toShareDoc(user.uid, fresh.name, detailsSongs);
      let id = fresh.shareId;
      if (id) await setDoc(doc(db, 'shares', id), data);
      else {
        const ref = await addDoc(collection(db, 'shares'), data); id = ref.id;
        await updateDoc(doc(db, `users/${user.uid}/playlists/${pl.id}`), { shareId: id });
      }
      setShareModal({ id, plId: pl.id, name: fresh.name, url: shareUrl(window.location, id) });
    } catch { toast.error('Couldn’t create the link. Check your connection and try again.'); }
    finally { setSharing(false); }
  };
  const stopSharing = async (m) => {
    try {
      await deleteDoc(doc(db, 'shares', m.id));
      await updateDoc(doc(db, `users/${user.uid}/playlists/${m.plId}`), { shareId: deleteField() });
      setShareModal(null); toast('Sharing stopped. The link no longer works.');
    } catch { toast.error('Couldn’t stop sharing. Try again.'); }
  };
  const copyLink = (url) => navigator.clipboard?.writeText(url).then(() => toast.success('Link copied')).catch(() => toast('Select the link and copy it')) || toast('Select the link and copy it');
  const openShared = async (id) => {
    pendingShare.current = null;
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    try {
      const snap = await getDoc(doc(db, 'shares', id));
      if (!snap.exists()) return toast.error('That shared playlist isn’t available any more.');
      const d = snap.data();
      setSelectedItem({ id: `share-${id}`, name: d.name, image: d.songs?.[0]?.image, songs: d.songs || [], shared: true });
      setCatalogSongs(d.songs || []); setTab('details');
    } catch { toast.error('Couldn’t open the shared playlist. Check your connection.'); }
  };
  const saveShared = async () => {
    try { await addDoc(collection(db, `users/${user.uid}/playlists`), { name: selectedItem.name, songs: detailsSongs.map(trimSong) }); toast.success('Saved to your library'); }
    catch { toast.error('Couldn’t save the playlist. Try again.'); }
  };
  useEffect(() => { if (user && pendingShare.current) openShared(pendingShare.current); }, [user?.uid]);
  useEffect(() => {
    const on = () => { const id = parseShareHash(window.location.hash); if (id && user) openShared(id); else if (id) pendingShare.current = id; };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, [user?.uid]);

  // ───────── Mini player ─────────
  const [mini, setMini] = useState(() => readSetting('void_mini') === '1');
  const [miniPos, setMiniPos] = useState(() => { try { const p = JSON.parse(readSetting('void_mini_pos')); return { x: +p.x || 0, y: +p.y || 0 }; } catch { return { x: 0, y: 0 }; } });
  useEffect(() => { writeSetting('void_mini', mini ? '1' : '0'); }, [mini]);
  useEffect(() => { writeSetting('void_mini_pos', JSON.stringify(miniPos)); }, [miniPos]);
  useEffect(() => { const reset = () => setMiniPos({ x: 0, y: 0 }); window.addEventListener('resize', reset); return () => window.removeEventListener('resize', reset); }, []);

  const online = useOnline();

  // ───────── Ads (appear once public/ads.json lists at least one) ─────────
  const adGate = useRef(null);
  const adCfg = useRef({ every: 5, ads: [] });
  const adOpen = useRef(false);
  const pendingAd = useRef(null);
  const [ad, setAd] = useState(null);
  useEffect(() => { loadAds(`${import.meta.env.BASE_URL}ads.json`).then((c) => { adCfg.current = c; adGate.current?.setEvery(c.every); }); }, []);
  useEffect(() => { adGate.current = user ? createAdGate(`void_ad_${user.uid}`, { every: adCfg.current.every }) : null; }, [user?.uid]);
  const adDue = () => !!adGate.current && !adOpen.current && adGate.current.due() && adCfg.current.ads.length > 0;
  const openAd = (pending) => {
    try { audioRef.current.pause(); ytPlayerRef.current?.pauseVideo?.(); } catch { /* player not ready */ }
    setIsPlaying(false);
    adOpen.current = true; pendingAd.current = pending; adGate.current.reset();
    const next = pickAd(adCfg.current.ads, sessionStorage.getItem('void_last_ad'));
    sessionStorage.setItem('void_last_ad', next.id);
    setAd(next);
  };
  const finishAd = () => {
    const p = pendingAd.current;
    adOpen.current = false; pendingAd.current = null; setAd(null);
    if (p) playSong(p.list, p.idx, { ...p.opts, afterAd: true });
  };

  // ───────── Auth, sign-out and player status ─────────
  const [confirmOut, setConfirmOut] = useState(false);
  const doSignOut = async () => {
    setConfirmOut(false);
    ++playbackRequest.current;
    persist();
    const sync = handoff.publish(false, true);
    flushListen(true);
    altAudioRef.current.pause();
    audioRef.current.pause();
    ytPlayerRef.current?.pauseVideo?.();
    setIsPlaying(false);
    // Do not block sign-out when offline.
    await Promise.race([Promise.all([sync, yearWrites.current]), new Promise(resolve => setTimeout(resolve, 1200))]);
    await onSignOut();
  };

  useEffect(() => { setBuffering(false); }, [currentSong?.source, currentSong?.id]);

  // JioSaavn home feed: use the live feed, fall back to the old search-based rows if it can't be reached
  const fetchHome = async (ls = langs) => {
    setLaunchBusy(true); setLaunchErr('');
    // The built-in rows load in parallel, so Home never sits waiting on the live feed
    if (!homeData.trending.length && !homeData.charts.length) fetchHomeFallback();
    try {
      const res = await fetchLaunch(ls);
      const sections = Array.isArray(res) ? res : res?.sections || [];
      if (sections.length) setLaunch(sections);
      else { setLaunch([]); setLaunchErr(res?.error || 'The feed came back empty.'); }
    } catch (e) { setLaunch([]); setLaunchErr(String(e?.message || e)); }
    finally { setLaunchBusy(false); }
  };
  useEffect(() => {
    active.current = true;
    fetchHome();
    return () => {
      active.current = false;
      ++playbackRequest.current;
      persist();
      for (const element of [audioRef.current, altAudioRef.current, preloaderRef.current]) retire(element);
      eqRef.current.engine?.close();
      toast.remove();
      document.title = 'Void Music';
    };
  }, []);

  const toggleLang = (l) => {
    const next = langs.includes(l) ? langs.filter((x) => x !== l) : [...langs, l];
    if (!next.length) return;
    setLangs(next); writeSetting('void_langs', JSON.stringify(next)); fetchHome(next);
  };
  const openLaunchItem = async (it) => {
    if (['album', 'playlist', 'artist'].includes(it.type)) return handleCardClick(it, it.type);
    const tid = toast.loading(`Loading ${getName(it)}…`);
    try {
      // Radio stations, mixes and shows have no feed endpoint in this API, so they play a search on their title
      const list = it.type === 'song' ? [await resolveSong(it)].filter(Boolean) : await APIs.saavn.search(it.name);
      toast.dismiss(tid);
      if (list.length) playSong(list, 0); else toast.error('Nothing playable found for this one');
    } catch { toast.error('Couldn’t load this one', { id: tid }); }
  };

  const playerDialog = useRef(null);
  const closePlayer = () => { setTheaterMode(false); setPop(false); };
  useDialogFocus(playerDialog, theaterMode, closePlayer);

  // Keyboard: / search, arrows seek, n/p skip, m mute, Esc closes Now Playing
  keysRef.current = (e) => {
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.querySelector('.modal')) return;
    if (e.key === '/') { e.preventDefault(); if (!theaterMode) searchRef.current?.focus(); }
    else if (!currentSong) return;
    else if (e.key === 'ArrowRight') seekTo(Math.min(duration, progress + 10));
    else if (e.key === 'ArrowLeft') seekTo(Math.max(0, progress - 10));
    else if (e.key === 'n') playSong(queue, qIndex + 1);
    else if (e.key === 'p') playSong(queue, qIndex - 1);
    else if (e.key === 'm') toggleMute();
  };
  useEffect(() => {
    const h = (e) => keysRef.current(e);
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, []);

  // ---------- derived values ----------
  const pct = duration ? (progress / duration) * 100 : 0;
  const bpct = Math.max(pct, duration ? (bufferProgress / duration) * 100 : 0);
  const hr = new Date().getHours();
  const greet = hr < 5 ? 'Good night' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  const launchHero = launch.find((x) => /trending/i.test(x.title))?.items.find((i) => i.type === 'song') || launch[0]?.items[0];
  const feat = launchHero || homeData.trending[0];
  const heroTrending = !launchHero || launch.some((x) => /trending/i.test(x.title) && x.items.includes(launchHero));
  const isCustom = !!custom;
  const noResults = results.state === 'ready' && !results.missing?.length && !resSongs.length && !resAlbums.length && !resArtists.length && !resPlaylists.length;
  const navTab = ['details', 'mood', 'artist'].includes(tab) ? lastMain.current : tab;
  const liveLiked = currentSong && isLiked(currentSong);
  const busy = buffering && isPlaying && !playError;

  // ---------- render helpers ----------
  const skeleton = (n = 6) => <div className="scroller">{Array.from({ length: n }, (_, i) => <div key={i} className="card"><div className="cover sk" /><div className="sk-line sk" /></div>)}</div>;

  const card = (it, type, badge) => (
    <article key={it.id} className={`card${type === 'artist' ? ' artist' : ''}`} tabIndex={0}
      onClick={() => handleCardClick(it, type)} onKeyDown={(e) => e.key === 'Enter' && handleCardClick(it, type)}>
      {badge && <span className={`sticker ${badge.cls}`}>{badge.text}</span>}
      <div className={`cover${type === 'artist' ? ' round' : ''}`}><img src={getImg(it.image)} alt="" loading="lazy" /></div>
      <h3>{getName(it)}</h3><p>{subOf(it, type)}</p>
    </article>
  );

  const shelf = (title, items, type) => items?.length > 0 && (
    <section className="shelf" key={title}><h2>{title}</h2><div className="scroller">{items.map((it, i) => card(it, type, i === 0 && badgeFor(title)))}</div></section>
  );

  const launchCard = (it, i, badge) => (
    <article key={`${it.id}-${i}`} className={`card${it.type === 'artist' ? ' artist' : ''}`} tabIndex={0}
      onClick={() => openLaunchItem(it)} onKeyDown={(e) => e.key === 'Enter' && openLaunchItem(it)}>
      {badge && <span className={`sticker ${badge.cls}`}>{badge.text}</span>}
      <div className={`cover${it.type === 'artist' ? ' round' : ''}`}><img src={getImg(it.image)} alt="" loading="lazy" /></div>
      <h3>{getName(it)}</h3><p>{decode(it.subtitle) || TYPE_LABEL[it.type] || ''}</p>
    </article>
  );
  const launchShelf = (sec) => (
    <section className="shelf" key={sec.id}>
      <h2>{decode(sec.title)}</h2>{sec.subtitle && <p className="sub shelf-sub">{decode(sec.subtitle)}</p>}
      <div className="scroller">{sec.items.map((it, i) => launchCard(it, i, i === 0 && badgeFor(decode(sec.title))))}</div>
    </section>
  );

  const row = (s, i, list, o = {}) => {
    const on = sameTrack(currentSong, s);
    const blocked = unavailable(s);
    const seconds = playableTime(on ? currentSong : s);
    const info = [getDesc(s), s.language, s.year].filter(Boolean).join(' · ') || sourceName(s);
    const note = trackNote(s);
    const liked = isLiked(s);
    return (
      <div key={`${s.id}-${i}`} className={`row${on ? ' on' : ''}`}>
        <button className="row-main" disabled={blocked} title={info}
          aria-label={`${blocked ? 'Unavailable' : on && isPlaying ? 'Pause' : 'Play'} ${getName(s)}, ${info}${preview(s) ? ', preview' : ''}`}
          onClick={() => on ? togglePlay() : playSong(list, i)}>
          <span className="pbtn" aria-hidden="true">{on && isPlaying ? <span className="eq"><i /><i /><i /></span> : <Ic.play s={14} />}</span>
          <img src={getImg(s.image)} alt="" loading="lazy" />
          <span className="meta">
            <b>{getName(s)}</b>
            <small>{info}</small>
            {note && <span className="preview-tag">{note}{seconds ? ' · ' + formatTime(seconds) : ''}</span>}
          </span>
        </button>
        <div className="row-acts">
          <button className={liked ? 'on' : ''} aria-label={liked ? 'Remove from liked songs' : 'Like'} onClick={() => toggleLike(s)}><Ic.heart s={18} fill={liked} /></button>
          <button aria-label="Add to playlist" onClick={() => { setSongToAdd(s); setShowAddToPlaylistModal(true); }}><Ic.plus s={18} /></button>
          <button aria-label="Play next" disabled={blocked} onClick={() => playNext(s)}><Ic.queue s={18} /></button>
          {o.remove && <button aria-label="Remove from playlist" disabled={savingPlaylist} onClick={() => o.remove(s, i)}><Ic.trash s={17} /></button>}
        </div>
        {!note && <span className="dur">{seconds ? formatTime(seconds) : '—'}</span>}
      </div>
    );
  };

  const ctl = (
    <div className="ctl">
      <button className={isShuffle ? 'on' : ''} aria-label="Shuffle" aria-pressed={isShuffle} onClick={toggleShuffle}><Ic.shuffle s={19} /></button>
      <button aria-label="Previous" disabled={qIndex <= 0} onClick={() => playSong(queue, qIndex - 1)}><Ic.prev s={20} /></button>
      <button className={`play${busy ? ' busy' : ''}`} aria-busy={busy} aria-label={isPlaying ? 'Pause' : 'Play'} onClick={togglePlay}>{isPlaying ? <Ic.pause s={22} /> : <Ic.play s={22} />}</button>
      <button aria-label="Next" disabled={qIndex + 1 >= queue.length} onClick={() => playSong(queue, qIndex + 1)}><Ic.next s={20} /></button>
      <button className={repeatMode !== 'none' ? 'on' : ''} aria-label={`Repeat: ${repeatMode}`} onClick={toggleRepeat}><Ic.repeat s={19} />{repeatMode === 'one' && <sup>1</sup>}</button>
    </div>
  );

  const scrub = (
    <div className="wave-row">
      <span>{formatTime(progress)}</span>
      <Wave id={currentSong?.id} progress={progress} duration={duration} onSeek={seekTo} valueText={`${formatTime(progress)} of ${formatTime(duration)}`} />
      <span>{formatTime(duration)}</span>
    </div>
  );

  const vol = muted ? 0 : volume;

  return (
    <div className="shell">
      <Toaster position="top-center" toastOptions={TOAST} />
      <a className="skip" href="#main">Skip to content</a>
      <p className="sr" aria-live="polite">{currentSong ? `${isPlaying ? 'Now playing' : 'Paused'}: ${getName(currentSong)}` : ''}</p>
      <div className="blobs" aria-hidden="true"><i /><i /><i /><i /></div>
      <div className="yt-host" aria-hidden="true"><div id="hidden-yt-player" /></div>

      {/* Rail (desktop) */}
      <nav className="rail" aria-label="Main">
        <div className="logo">void</div>
        {NAV.map(([k, label, ic]) => { const I = Ic[ic]; return (
          <button key={k} className={navTab === k ? 'on' : ''} aria-current={navTab === k ? 'page' : undefined} onClick={() => setTab(k)}><I /><span>{label}</span></button>
        ); })}
        <div className="grow" />
        <button onClick={() => setConfirmOut(true)}><Ic.logout /><span>Sign out</span></button>
      </nav>

      <main className="main" id="main" tabIndex={-1} ref={containerRef}>
        <header className="top">
          <div className="m-logo">void</div>
          <form className="search" role="search" onSubmit={e => { e.preventDefault(); doSearch(); }}>
            <input ref={searchRef} aria-label="Search music" placeholder={`Search ${APIs[source].name}`} value={searchQuery}
              enterKeyHint="search" onChange={e => changeSearch(e.target.value)} />
            {searchQuery && <button type="button" aria-label="Clear search" onClick={() => { changeSearch(''); searchRef.current?.focus(); }}><Ic.x s={17} /></button>}
            <button type="submit" className="submit-search" aria-label="Submit search"><Ic.search s={20} /></button>
          </form>
          <button className="mini-toggle" aria-pressed={mini} aria-label={mini ? 'Close mini player' : 'Open mini player'} onClick={() => setMini((m) => !m)}><Ic.disc s={20} /></button>
          <button className="avatar-btn" aria-label="Settings and account" onClick={() => setTab('profile')}>{(user.email || '?')[0]}</button>
          {!online && <p className="offline" role="status"><Ic.wifiOff s={16} />You’re offline. Search, streaming and sign-in need a connection.</p>}
        </header>

        <div className="page" key={`${tab}-${tab === 'details' ? selectedItem?.id : ''}`}>
          {/* HOME */}
          {tab === 'home' && (<>
            <div className="intro-line">
              <h1 className="h1">{greet}</h1>
              <button className="chip language-toggle" aria-expanded={showLanguages}
                aria-label={`Music languages, ${langs.join(', ')}`} onClick={() => setShowLanguages(open => !open)}>
                {langs.length > 2 ? `${langs.length} languages` : langs.map(l => l[0].toUpperCase() + l.slice(1)).join(' + ')}
                <Ic.down s={16} />
              </button>
            </div>
            {handoff.enabled && handoff.remote && (
              <section className="continue-panel">
                <img src={getImg(handoff.remote.song.image)} alt="" />
                <span className="meta">
                  <small>{handoff.remote.device} · {formatTime(handoff.remote.position)} · {handoff.remote.queue.length} queued</small>
                  <b>{getName(handoff.remote.song)}</b>
                </span>
                <button className="btn pri" onClick={handoff.take}><Ic.play s={16} />Continue here</button>
              </section>
            )}
            {showLanguages && <div className="chips langs" role="group" aria-label="Music languages">
              {LANGS.map((l) => <button key={l} aria-pressed={langs.includes(l)} className={`chip${langs.includes(l) ? ' on' : ''}`} onClick={() => toggleLang(l)}>{l[0].toUpperCase() + l.slice(1)}</button>)}
            </div>}
            {launchBusy && !launch.length && !launchErr && <p className="status sub" role="status"><span className="spin" aria-hidden="true" />Loading JioSaavn’s home feed…</p>}
            {launchErr && !launch.length && (
              <div className="notice" role="status">
                <p><b>The live feed didn’t load.</b> You can still explore the picks below.</p>
                <button className="btn" onClick={() => fetchHome()}>Try again</button>
              </div>
            )}
            {feat ? (
              <section className="feat">
                <div className="feature-copy">
                  <span className="kicker"><Ic.disc s={18} />{heroTrending ? 'Trending now' : 'Featured'}</span>
                  <h2>{getName(feat)}</h2>
                  <p>{getDesc(feat)}</p>
                </div>
                <div className="sleeve" aria-hidden="true"><img src={getImg(feat.image)} alt="" /></div>
                <div className="acts">
                  <button className="btn pri" onClick={() => launchHero ? openLaunchItem(launchHero) : playSong(homeData.trending, 0)}>
                    <Ic.play s={18} />{launchHero && ['album', 'playlist', 'artist'].includes(launchHero.type) ? 'Open ' + launchHero.type : 'Play now'}
                  </button>
                  {!launchHero && <button className="btn" onClick={() => addToQueue(feat)}><Ic.queue s={18} />Add to queue</button>}
                </div>
              </section>
            ) : loading && <div className="feat sk" style={{ height: 260 }} />}

            <DailyMixes uid={user.uid} liked={likedSongs} history={history} playlists={personalLists}
              trending={homeData.trending} followed={followed} play={playSong} image={getImg}
              open={mix => { setSelectedItem(mix); setTab('details'); }} />
            {history.length > 0 && (
              <section className="shelf"><h2>Jump back in</h2>
                <div className="quick">{history.slice(0, 6).map((s, i) => (
                  <button key={`${s.source || 'saavn'}-${s.id}`} className="tile" onClick={() => playSong(history, i)} aria-label={`Play ${getName(s)}`}><img src={getImg(s.image)} alt="" /><span className="t"><b>{getName(s)}</b><small>{subtitle(s)}</small></span><span className="pbtn" aria-hidden="true"><Ic.play s={14} /></span></button>
                ))}</div>
              </section>
            )}

            <section className="shelf"><h2>Pick a mood</h2>
              <div className="chips">{MOODS.map((m) => <button key={m.id} className="chip" style={{ '--c': m.color }} onClick={() => handleCardClick(m, 'mood')}><i />{m.name}</button>)}</div>
            </section>

            {launch.length > 0 ? launch.map(launchShelf) : (<>
            {homeData.trending.length > 0 && (
              <section className="shelf"><h2>Trending now</h2>
                <div className="rows">{homeData.trending.slice(0, 10).map((s, i) => row(s, i, homeData.trending))}</div>
              </section>
            )}

            {loading && !homeData.charts.length && <section className="shelf"><h2>Top charts</h2>{skeleton()}</section>}
            {SHELVES.map(([t, k, ty]) => shelf(t, homeData[k], ty))}
            {!loading && !homeData.trending.length && !homeData.charts.length && <p className="empty">We couldn’t load your picks. Try searching for a song or artist.</p>}
            </>)}
          </>)}

          {/* SEARCH */}
          {tab === 'search' && (<>
            <h1 className="h1">Search</h1>
            <div className="chips" role="tablist" aria-label="Music source">
              {Object.entries(APIs).map(([k, a]) => (
                <button key={k} role="tab" aria-selected={source === k} className={`chip${source === k ? ' on' : ''}`} onClick={() => doSearch(searchQuery, k)}>{a.name}</button>
              ))}
            </div>
            {!searched && (<>
              {recent.length > 0 && (
                <section className="shelf">
                  <div className="recent-head">
                    <h2>Recent searches</h2>
                    <button className="link-btn" onClick={() => setRecent([])} aria-label="Clear recent searches">Clear all</button>
                  </div>
                  <div className="chips">{recent.map((r) => <button key={r} className="chip" onClick={() => doSearch(r)}>{r}</button>)}</div>
                </section>
              )}
              <section className="shelf"><h2>Browse by mood</h2>
                <div className="moods">{MOODS.map((m) => <button key={m.id} className="mood" style={{ '--c': m.color }} onClick={() => handleCardClick(m, 'mood')}>{m.name}</button>)}</div>
              </section>
            </>)}
            {searched && <p className="search-summary" role="status">
              {results.state === 'loading' ? 'Searching' : results.state === 'error' ? 'Search failed on' : 'Results from'} {APIs[source].name} for “{searched}”
            </p>}
            {results.state === 'loading' && <div className="result-skeleton" aria-hidden="true">
              {[0, 1, 2, 3].map(i => <div key={i} className="sk" />)}
            </div>}
            {(results.state === 'error' || !!results.missing?.length) && (
              <div className="notice" role="alert">
                <p>{results.missing?.length
                  ? `Couldn’t load ${results.missing.join(', ')}. Other results are still available.`
                  : `Couldn’t reach ${APIs[source].name}. Try again or choose another source.`}</p>
                <button className="btn" onClick={() => doSearch(searched)}>Try again</button>
              </div>
            )}
            {resSongs.length > 0 && <section className="shelf"><h2>Songs</h2><div className="rows one">{resSongs.map((s, i) => row(s, i, resSongs))}</div></section>}
            {shelf('Albums', resAlbums, 'album')}{shelf('Artists', resArtists, 'artist')}{shelf('Playlists', resPlaylists, 'playlist')}
            {noResults && <p className="empty" role="status">Nothing found for “{searched}” on {APIs[source].name}. Try another source or a different spelling.</p>}
          </>)}

          {/* MOOD */}
          {tab === 'mood' && selectedItem && (<>
            <button className="back" onClick={() => setTab(lastMain.current)}><Ic.back s={18} />Back</button>
            <header className="mood-head" style={{ '--c': selectedItem.color }}><h1 className="h1">{selectedItem.name}</h1><p>Playlists picked for this mood.</p></header>
            {loading ? skeleton() : <div className="grid">{moodPlaylists.map((p) => card(p, 'playlist'))}</div>}
          </>)}

          {/* DETAILS */}
          {tab === 'details' && selectedItem && (<>
            <button className="back" onClick={() => setTab(lastMain.current)}><Ic.back s={18} />Back</button>
            <div className="detail">
              <aside>
                <img src={getImg(selectedItem.image || detailsSongs[0]?.image)} alt="" />
                <h1 className="h1">{getName(selectedItem)}</h1>
                <p className="sub">{selectedItem.shared ? `Shared with you, ${detailsSongs.length} songs` : selectedItem.songs ? `${detailsSongs.length} songs` : getDesc(selectedItem)}</p>
                <div className="acts">
                  <button className="btn pri" disabled={!detailsSongs.some(song => !unavailable(song))} onClick={() => playSong(detailsSongs.filter(song => !unavailable(song)), 0)}><Ic.play s={18} />Play</button>
                  <button className="btn" disabled={!detailsSongs.length} onClick={() => playShuffled(detailsSongs)}><Ic.shuffle s={18} />Shuffle</button>
                  {custom?.groupId && <button className="btn" onClick={() => rooms.manage(custom.groupId)}>
                    <Ic.share s={18} />{custom.ownerUid === user.uid ? 'Manage invites' : 'Members'} ({custom.members.length})
                  </button>}
                  {isCustom && !custom.groupId && <button className="btn"
                    onClick={() => openNewPlaylist(detailsSongs, false, true, custom.name.slice(0, 104) + ' · Together')}>Collaborative copy</button>}
                  {isCustom && !custom.groupId && <button className="btn" disabled={sharing || !detailsSongs.length} onClick={() => sharePlaylist(selectedItem)}><Ic.share s={18} />Share</button>}
                  {selectedItem.mix && <button className="btn" onClick={() => openNewPlaylist(detailsSongs, false, false, selectedItem.name)}><Ic.plus s={18} />Save mix</button>}
                  {selectedItem.shared && <button className="btn" disabled={!detailsSongs.length} onClick={saveShared}><Ic.plus s={18} />Save to my library</button>}
                  {isCustom && (!custom.groupId || custom.ownerUid === user.uid) && <button className="btn danger" disabled={savingPlaylist} onClick={() => setDeleteTarget(custom)}><Ic.trash s={18} />Delete</button>}
                </div>
              </aside>
              <div>
                {loading && !isCustom && !selectedItem.mix ? skeleton(4)
                  : detailsSongs.length ? <div className="rows one">{detailsSongs.map((s, i) => row(s, i, detailsSongs, isCustom ? { remove: removeFromPlaylist } : {}))}</div>
                  : <p className="empty">No songs here yet. Use the plus button on any song to add it to this playlist.</p>}
              </div>
            </div>
          </>)}

          {/* LIBRARY */}
          {tab === 'library' && (<>
            <div className="intro-line">
              <h1 className="h1">Your library</h1>
              <button className="btn" onClick={() => setImporting(true)}><Ic.download s={17} />Import from Spotify</button>
            </div>
            <div className="seg library-tabs" role="group" aria-label="Library sections">
              {[['playlists', 'Playlists'], ['liked', 'Liked songs'], ['recent', 'Recent'], ['artists', 'Artists'], ['recap', 'Year in review'], ['stats', 'Stats']].map(([key, label]) => (
                <button key={key} aria-pressed={libTab === key} onClick={() => { setLibTab(key); setLibraryQuery(''); }}>{label}</button>
              ))}
            </div>
            {libTab === 'playlists' && rooms.problem && <p className="hint warn" role="status">Collaborative playlists are unavailable. Your personal playlists are still here.</p>}
            {libTab === 'recap' ? <Recap uid={user.uid} image={getImg} /> : libTab !== 'stats' ? (
              <LibraryItems tab={libTab} items={{ playlists: userPlaylists, liked: likedSongs, recent: history, artists: followed }[libTab]}
                query={libraryQuery} onQuery={setLibraryQuery} row={row} image={getImg} name={getName}
                open={handleCardClick} create={() => openNewPlaylist([])} play={playSong} shuffle={playShuffled} />
            ) : stats?.plays ? (
              <div className="stats">
                <dl className="stat-tiles">
                  <div><dt>Time listened</dt><dd>{fmtDuration(stats.seconds)}</dd></div>
                  <div><dt>Songs played</dt><dd>{stats.plays}</dd></div>
                  <div><dt>Counting since</dt><dd>{fmtDate(stats.since)}</dd></div>
                </dl>
                <section className="shelf"><h2>Top artists</h2>
                  <ol className="rank">{topOf(stats.artists).map((a, i, all) => (
                    <li key={a.key}><button onClick={() => openArtist({ id: a.id, name: a.name })}>
                      <span className="rk">{i + 1}</span><span className="rname">{decode(a.name)}</span>
                      <span className="bar" style={{ '--w': `${(a.n / all[0].n) * 100}%` }} aria-hidden="true" /><span className="rn">{a.n} {a.n === 1 ? 'play' : 'plays'}</span>
                    </button></li>
                  ))}</ol>
                </section>
                <section className="shelf"><h2>Top songs</h2>
                  <ol className="rank">{topOf(stats.songs).map((s, i, all) => (
                    <li key={s.key}><div className="rowish">
                      <span className="rk">{i + 1}</span><img src={getImg(s.image)} alt="" loading="lazy" /><span className="rname"><b>{decode(s.name)}</b><small>{decode(s.artist)}</small></span>
                      <span className="bar" style={{ '--w': `${(s.n / all[0].n) * 100}%` }} aria-hidden="true" /><span className="rn">{s.n} {s.n === 1 ? 'play' : 'plays'}</span>
                    </div></li>
                  ))}</ol>
                </section>
                <p className="hint">A song counts once you’ve heard 30 seconds of it. Your stats are stored in your account only.</p>
              </div>
            ) : <p className="empty">Play some music and your listening stats will appear here. A song counts once you’ve heard 30 seconds of it.</p>}
          </>)}

          {/* ARTIST */}
          {tab === 'artist' && artist && (<>
            <button className="back" onClick={() => setTab(lastMain.current)}><Ic.back s={18} />Back</button>
            {artist.status === 'loading' && <header className="artist-head" aria-busy="true"><div className="avatar-lg sk" /><div><h1 className="h1">{decode(artist.name || 'Loading…')}</h1></div></header>}
            {artist.status === 'error' && (
              <div className="notice" role="alert"><p><b>We couldn’t load this artist.</b> Check your connection and try again.</p>
                <button className="btn" onClick={() => openArtist({ id: artist.id, name: artist.name, image: artist.image })}>Try again</button></div>
            )}
            {artist.status === 'ready' && (<>
              <header className="artist-head">
                <img className="avatar-lg" src={getImg(artist.image)} alt="" />
                <div>
                  <h1 className="h1">{decode(artist.name)}{artist.verified && <span className="tag inline">Verified</span>}</h1>
                  {artist.followers > 0 && <p className="sub">{compact(artist.followers)} followers</p>}
                  <div className="acts">
                    <button className="btn pri" disabled={!artist.songs.length} onClick={() => playSong(artist.songs, 0)}><Ic.play s={18} />Play</button>
                    <button className="btn" disabled={!artist.songs.length} onClick={() => playShuffled(artist.songs)}><Ic.shuffle s={18} />Shuffle</button>
                    <button className={`btn${isFollowing(artist.id) ? ' on' : ''}`} aria-pressed={isFollowing(artist.id)} onClick={() => toggleFollow(artist)}>
                      {isFollowing(artist.id) ? <><Ic.check s={18} />Following</> : <><Ic.plus s={18} />Follow</>}
                    </button>
                  </div>
                </div>
              </header>
              {artist.songs.length > 0 && <section className="shelf"><h2>Popular</h2><div className="rows">{artist.songs.slice(0, 10).map((s, i) => row(s, i, artist.songs))}</div></section>}
              {shelf('Albums', artist.albums, 'album')}{shelf('Singles', artist.singles, 'album')}{shelf('Fans also like', artist.similar, 'artist')}
              {!artist.songs.length && !artist.albums.length && !artist.singles.length && <p className="empty">There’s nothing to show for this artist yet.</p>}
            </>)}
          </>)}

          {/* SETTINGS */}
          {tab === 'profile' && (
            <div className="set">
              <header className="me"><div className="avatar">{user.email[0].toUpperCase()}</div><div><h1 className="h1" style={{ margin: 0 }}>Settings</h1><p className="sub">{user.email}</p></div></header>
              <section><h2>Your library</h2>
                <div className="set-row"><span>Liked songs</span><b>{likedSongs.length}</b></div>
                <div className="set-row"><span>Playlists</span><b>{userPlaylists.length}</b></div>
                <div className="set-row"><span>Played recently</span><b>{history.length}</b></div>
              </section>
              <Appearance theme={theme} />
              <section><h2>Devices</h2>
                <div className="set-row">
                  <span>Sync playback and queue</span>
                  <button className={'switch' + (handoff.enabled ? ' on' : '')} role="switch"
                    aria-checked={handoff.enabled} aria-label="Sync playback and queue" onClick={handoff.toggle}><i /></button>
                </div>
                <p className="hint">When enabled, your account saves the current track, position and up to 60 queued songs. Use Continue here on Home to switch devices.</p>
                {handoff.enabled && handoff.error && <p className="hint warn" role="status">
                  Sync is unavailable. Your queue still works here. <button className="link-btn" onClick={handoff.retry}>Retry</button>
                </p>}
              </section>
              <section><h2>Playback</h2>
                <div className="set-row"><span>Audio quality</span><div className="chips">{QUALITIES.map(([k, l]) => <button key={k} aria-pressed={quality === k} className={`chip${quality === k ? ' on' : ''}`} onClick={() => handleQualityChange(k)}>{l}</button>)}</div></div>
                <div className="set-row"><span>Speed</span><div className="chips">{SPEEDS.map((s) => <button key={s} aria-pressed={speed === s} className={`chip${speed === s ? ' on' : ''}`} onClick={() => applySpeed(s)}>{s}×</button>)}</div></div>
                <div className="set-row"><span>Sleep timer</span><div className="chips">{SLEEP.map((m) => <button key={m} aria-pressed={sleepMin === m} className={`chip${sleepMin === m ? ' on' : ''}`} onClick={() => applySleep(m)}>{m ? `${m} min` : 'Off'}</button>)}</div></div>
              </section>
              <Sound crossfade={sound.crossfade} onCrossfade={(secs) => setSound((x) => ({ ...x, crossfade: secs }))}
                eq={sound.eq} eqSupported={eqSupported} onEqToggle={setEqOn}
                onEqGain={(i, v) => setSound((x) => ({ ...x, eq: { ...x.eq, gains: x.eq.gains.map((g, k) => (k === i ? v : g)) } }))}
                onEqPreset={(g) => setSound((x) => ({ ...x, eq: { ...x.eq, gains: [...g] } }))} />
              <section><h2>App</h2>
                <div className="set-row"><span>{install.installed ? 'Void is installed on this device' : 'Install Void for quick access and an app-like window'}</span>
                  {install.canInstall && <button className="btn" onClick={install.install}><Ic.download s={18} />Install</button>}</div>
                {install.ios && <p className="hint">On iPhone or iPad, tap the Share button in Safari, then “Add to Home Screen”.</p>}
                {!install.canInstall && !install.installed && !install.ios && <p className="hint">If your browser can install apps, you’ll find an Install option in its address bar or menu.</p>}
                <p className="hint">Offline, the app still opens, but search and streaming need a connection.</p>
              </section>
              <section><h2>Keyboard shortcuts</h2>
                <div className="set-row"><span>Play or pause</span><kbd>Space</kbd></div>
                <div className="set-row"><span>Seek 10 seconds</span><kbd>← →</kbd></div>
                <div className="set-row"><span>Next or previous</span><kbd>N / P</kbd></div>
                <div className="set-row"><span>Mute</span><kbd>M</kbd></div>
                <div className="set-row"><span>Focus search</span><kbd>/</kbd></div>
              </section>
              <button className="btn danger" onClick={() => setConfirmOut(true)}><Ic.logout s={18} />Sign out</button>
            </div>
          )}
        </div>
      </main>

      {/* Dock */}
      {currentSong && (
        <div className="dock">
          <span className={`sticker ${isPlaying ? 's-mint' : 's-peach'}`}>{isPlaying ? 'Playing' : 'Paused'}</span>
          <i className="dock-line" style={{ width: `${pct}%` }} />
          <button className="dock-track" onClick={() => setTheaterMode(true)} aria-label="Open now playing">
            <img src={getImg(currentSong.image)} alt="" />
            <span className="meta"><b>{getName(currentSong)}</b><small className={playError ? 'err' : ''}>{playError ? 'Couldn’t play this track' : subtitle(currentSong)}</small></span>
          </button>
          <div className="dock-center">{ctl}{scrub}</div>
          <div className="dock-right">
            <button className={liveLiked ? 'on' : ''} aria-label="Like" onClick={() => toggleLike(currentSong)}><Ic.heart s={19} fill={liveLiked} /></button>
            <button aria-label="Lyrics" onClick={() => openPanel('lyrics')}><Ic.mic s={19} /></button>
            <button aria-label="Queue" onClick={() => openPanel('queue')}><Ic.queue s={19} /></button>
            <button className={muted ? 'on' : ''} aria-label={muted ? 'Unmute' : 'Mute'} onClick={toggleMute}><Ic.volume s={19} /></button>
            <input className="scrub vol" type="range" aria-label="Volume" min="0" max="1" step="0.05" value={vol}
              style={{ '--p': `${vol * 100}%`, '--b': `${vol * 100}%` }} onChange={(e) => changeVol(+e.target.value)} onPointerUp={(e) => e.currentTarget.blur()} />
            <button aria-label="Open now playing" onClick={() => setTheaterMode(true)}><Ic.expand s={19} /></button>
          </div>
          <div className="dock-m ctl">
            <button className={`play${busy ? ' busy' : ''}`} aria-busy={busy} aria-label={isPlaying ? 'Pause' : 'Play'} onClick={togglePlay}>{isPlaying ? <Ic.pause s={22} /> : <Ic.play s={22} />}</button>
            <button aria-label="Next" disabled={qIndex + 1 >= queue.length} onClick={() => playSong(queue, qIndex + 1)}><Ic.next s={20} /></button>
          </div>
        </div>
      )}

      {mini && (
        <MiniPlayer song={currentSong} queue={queue} qIndex={qIndex} isPlaying={isPlaying} progress={progress} duration={duration} volume={muted ? 0 : volume}
          isShuffle={isShuffle} repeatMode={repeatMode} pos={miniPos} setPos={setMiniPos} h={{ name: getName, desc: subtitle, img: getImg, time: formatTime, playableTime }}
          onClose={() => setMini(false)} onToggle={togglePlay} onPrev={() => playSong(queue, qIndex - 1)} onNext={() => playSong(queue, qIndex + 1)}
          onSeek={seekTo} onVolume={changeVol} onMute={toggleMute} onShuffle={toggleShuffle} onRepeat={toggleRepeat} onPlayAt={(i) => playSong(queue, i)} />
      )}

      {/* Now playing */}
      <section ref={playerDialog} role="dialog" tabIndex={-1} aria-modal={theaterMode || undefined} inert={theaterMode ? undefined : ''}
        className={`np${theaterMode ? ' open' : ''}${pop ? ' pop' : ''}`} aria-hidden={!theaterMode} aria-label="Now playing">
        <button className="np-close" aria-label="Close now playing" onClick={closePlayer}><Ic.down s={26} /></button>
        {currentSong && (<>
          <div className="np-stage">
            <div className="np-art">
              <img src={getImg(currentSong.image)} alt="" />
              <span className={`sticker ${isPlaying ? 's-yellow' : 's-peach'}`}>{isPlaying ? 'Now playing' : 'Paused'}</span>
            </div>
            <div className="np-title">
              <h2>{getName(currentSong)}</h2>
              <p>{getDesc(currentSong) && <button className="artist-link" onClick={() => { closePlayer(); openArtistOf(currentSong); }}>{getDesc(currentSong)}</button>}</p>
              <span className="source-tag">{[sourceName(currentSong), trackNote(currentSong)].filter(Boolean).join(' · ')}</span>
            </div>
            {playError && <p className="np-err" role="alert">
              <Ic.alert s={16} />This track couldn’t be played.
              <button onClick={() => playSong(queue, qIndex)}>Retry</button>
              {qIndex + 1 < queue.length && <button onClick={() => playSong(queue, qIndex + 1)}>Skip to next</button>}
            </p>}
            {scrub}
            <div className="big">{ctl}</div>
            <div className="np-tools">
              <button aria-label="Playback speed" onClick={() => applySpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])}>{speed}×</button>
              <button className={sleepMin ? 'on' : ''} aria-label="Sleep timer" onClick={() => applySleep(SLEEP[(SLEEP.indexOf(sleepMin) + 1) % SLEEP.length])}><Ic.moon s={17} />{sleepMin ? `${sleepMin} min` : 'Sleep'}</button>
              <button className={liveLiked ? 'on' : ''} onClick={() => toggleLike(currentSong)}><Ic.heart s={17} fill={liveLiked} />Like</button>
              <button onClick={() => openPanel('lyrics')}><Ic.mic s={17} />Lyrics</button>
              <button onClick={() => openPanel('queue')}><Ic.queue s={17} />Queue</button>
            </div>
          </div>
          <aside className="np-panel">
            <div className="tabs" role="tablist">
              <button role="tab" aria-selected={panel === 'queue'} className={panel === 'queue' ? 'on' : ''} onClick={() => setPanel('queue')}>Up next ({queue.length})</button>
              <button role="tab" aria-selected={panel === 'lyrics'} className={panel === 'lyrics' ? 'on' : ''} onClick={() => openPanel('lyrics')}>Lyrics</button>
              <button className="panel-x" aria-label="Close panel" onClick={() => setPop(false)}><Ic.x s={20} /></button>
            </div>
            {panel === 'queue' && queue.length > 0 && (
              <div className="queue-save">
                <span>{qIndex + 1} of {queue.length}</span>
                <button className="chip" onClick={() => openNewPlaylist(queue, true)}>
                  <Ic.plus s={16} />Save as playlist
                </button>
              </div>
            )}
            <div className="panel-body">
              {panel === 'lyrics' ? <Lyrics data={lyricsData} time={progress} canSeek onSeek={seekTo} onRetry={() => { lyricsFor.current = null; loadLyrics(currentSong); }} />
                : <QueueList queue={queue} index={qIndex} playing={isPlaying} name={getName} image={getImg} describe={subtitle}
                    select={i => i === qIndex ? togglePlay() : playSong(queue, i)} move={moveInQueue} remove={removeFromQueue} />}
            </div>
          </aside>
        </>)}
      </section>

      {/* Mobile nav */}
      <nav className="bnav" aria-label="Main">
        {NAV.map(([k, label, ic]) => { const I = Ic[ic]; return (
          <button key={k} className={navTab === k ? 'on' : ''} aria-current={navTab === k ? 'page' : undefined} onClick={() => setTab(k)}><I s={22} /><span>{label}</span></button>
        ); })}
      </nav>

      {/* Dialogs */}
      <GroupDialogs rooms={rooms} uid={user.uid} copy={copyLink}
        open={pl => handleCardClick(pl, 'playlist_custom')}
        exit={() => { setTab('library'); setLibTab('playlists'); setSelectedItem(null); }} />
      {importing && <SpotifyImport close={() => setImporting(false)} save={async (name, tracks) => {
        await addDoc(collection(db, 'users', user.uid, 'playlists'), { name, songs: tracks.map(trimSong) });
        setLibraryQuery(''); setLibTab('playlists');
        toast.success('Playlist imported');
      }} />}
      {playlistDraft && (
        <Modal as="form" titleId="modal-new-h" onClose={() => !savingPlaylist && setPlaylistDraft(null)}
          onSubmit={e => { e.preventDefault(); createPlaylist(); }}>
          <h2 id="modal-new-h">{playlistDraft.fromQueue ? 'Save queue as playlist' : 'New playlist'}</h2>
          {playlistDraft.fromQueue && <div className="playlist-preview">
            <div className="cover collage">{playlistDraft.songs.slice(0, 4).map((s, i) => <img key={i} src={getImg(s.image)} alt="" />)}</div>
            <p>{playlistDraft.songs.length} {playlistDraft.songs.length === 1 ? 'song' : 'songs'} in queue order, including the current track.</p>
          </div>}
          <input data-autofocus maxLength={playlistDraft.collaborative ? 120 : undefined} aria-label="Playlist name" placeholder="Give it a name" value={newPlaylistName}
            readOnly={savingPlaylist} onChange={e => setNewPlaylistName(e.target.value)} />
          <label className="group-toggle">
            <input type="checkbox" checked={playlistDraft.collaborative} disabled={savingPlaylist}
              onChange={e => setPlaylistDraft({ ...playlistDraft, collaborative: e.target.checked })} />
            Collaborative playlist
          </label>
          {playlistDraft.collaborative && <p className="sub">
            {playlistDraft.songs.length > 200 ? 'Choose up to 200 songs for a collaborative playlist.' :
              'Start with invites closed. You can enable the link after saving. Members can add and remove songs.'}
          </p>}
          <div className="acts">
            <button type="button" className="btn" disabled={savingPlaylist} onClick={() => setPlaylistDraft(null)}>Cancel</button>
            <button type="submit" className="btn pri" disabled={savingPlaylist || !newPlaylistName.trim() || (playlistDraft.collaborative && (playlistDraft.songs.length > 200 || newPlaylistName.length > 120))}>{savingPlaylist ? 'Saving…' : 'Create playlist'}</button>
          </div>
        </Modal>
      )}
      {deleteTarget && (
        <Modal titleId="delete-title" onClose={() => !savingPlaylist && setDeleteTarget(null)}>
          <h2 id="delete-title">Delete playlist?</h2>
          <p className="sub">“{deleteTarget.name}” will be removed {deleteTarget.groupId ? 'for all members' : 'from your library'}. This can’t be undone.</p>
          {deleteTarget.shareId && <p className="sub">The shared link will still work. To disable it first, cancel and choose Share, then Stop sharing.</p>}
          <div className="acts">
            <button className="btn" data-autofocus disabled={savingPlaylist} onClick={() => setDeleteTarget(null)}>Cancel</button>
            <button className="btn danger" disabled={savingPlaylist} onClick={() => deletePlaylist(deleteTarget)}>Delete playlist</button>
          </div>
        </Modal>
      )}
      {showAddToPlaylistModal && (
        <Modal titleId="modal-add-h" onClose={() => setShowAddToPlaylistModal(false)}>
          <h2 id="modal-add-h">Add to playlist</h2>
          {userPlaylists.length ? (
            <div className="pick">{userPlaylists.map((pl) => (
              <button key={pl.id} disabled={savingPlaylist || pl.songs?.some(song => sameTrack(song, songToAdd))} onClick={() => addToPlaylist(pl.id)}>
                <span className="pick-ic"><Ic.library s={18} /></span>{pl.name}{pl.groupId && <small>Collaborative</small>}
                {pl.songs?.some(song => sameTrack(song, songToAdd)) && <small>Already added</small>}
              </button>
            ))}</div>
          ) : <p className="empty">You don’t have any playlists yet.</p>}
          <div className="acts">
            <button className="btn" onClick={() => setShowAddToPlaylistModal(false)}>Cancel</button>
            <button className="btn pri" disabled={savingPlaylist} onClick={() => { setShowAddToPlaylistModal(false); openNewPlaylist([songToAdd]); }}><Ic.plus s={18} />New playlist</button>
          </div>
        </Modal>
      )}
      {shareModal && (
        <Modal titleId="modal-share-h" onClose={() => setShareModal(null)}>
          <h2 id="modal-share-h">Share “{shareModal.name}”</h2>
          <p className="sub">Anyone signed in to Void who opens this link can listen and save a copy. Sharing again refreshes it with your latest songs.</p>
          <div className="copy-row">
            <input readOnly aria-label="Share link" value={shareModal.url} data-autofocus onFocus={(e) => e.target.select()} />
            <button className="btn pri" onClick={() => copyLink(shareModal.url)}>Copy link</button>
          </div>
          <div className="acts">
            <button className="btn danger" onClick={() => stopSharing(shareModal)}>Stop sharing</button>
            {navigator.share && <button className="btn" onClick={() => navigator.share({ title: shareModal.name, url: shareModal.url }).catch(() => {})}>Share…</button>}
            <button className="btn" onClick={() => setShareModal(null)}>Done</button>
          </div>
        </Modal>
      )}
      {confirmOut && (
        <Modal titleId="modal-out-h" onClose={() => setConfirmOut(false)}>
          <h2 id="modal-out-h">Sign out of Void?</h2>
          <p className="sub">Your music will stop. Your likes, playlists and history stay saved to your account.</p>
          <div className="acts"><button className="btn" data-autofocus onClick={() => setConfirmOut(false)}>Stay signed in</button><button className="btn danger" onClick={doSignOut}><Ic.logout s={18} />Sign out</button></div>
        </Modal>
      )}
      {ad && <AdBreak ad={ad} onDone={finishAd} />}
    </div>
  );
}
