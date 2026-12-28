# Void

Void is a React music player with search across providers, personal and collaborative playlists, and cross-device playback. The frontend uses TypeScript, Vite and Firebase.

## Run locally

Use Node 24 and npm. From the repository root, install the locked dependencies and start the Vite server.

```sh
npm ci
test -f .env.local || cp .env.example .env.local
npm run dev
```

If you already have `.env.local`, keep it. Set the Firebase client values for your development project before starting the server. Use a test account for manual checks. The unit tests and production build can run without these settings.

Vite embeds the `VITE_*` values used by the client in the bundle. Keep private credentials out of these settings. The optional SoundCloud and Qobuz integrations still reference provider credentials in the browser. Leave private values unset and use a server-side integration for those providers before enabling them with private credentials.

## Where to change the app

| Directory | Responsibility |
| --- | --- |
| `src/app` | `Session.tsx` handles authentication and mounts a fresh app per user. `App.tsx` connects the screens, navigation and player. |
| `src/domain` | Shared music types, track identity, credits, durations, display helpers and saved account data |
| `src/catalog` | Provider adapters, search, home feed, artist, mood and detail screens |
| `src/library` | Library tabs, playlists, collaboration, sharing, imports, mixes and recaps |
| `src/player` | Queue reducer, playback engine, native controls, lyrics, handoff and listening counters |
| `src/account` | Sign-in UI, settings, plans and account subscriptions |
| `src/platform` | Firebase initialization, browser installation and payment integrations |
| `src/ui` and `src/styles` | Reusable controls, dialogs, appearance and CSS |

Start each change in the feature that owns it. Keep reusable data transformations independent of React. The standalone server handlers `home.js`, `_lib.js` and `verify.js` are outside the frontend build.

### Playback and account data

- Use `trackKey` or `sameTrack` for provider-aware identity. Missing sources in older saves default to Saavn. For queue edits, use the index to identify one occurrence of a repeated track.
- Change the queue and its selected index together in `src/player/queue.ts`. Derive the current song from that pair.
- Validate external data at the point of entry. TypeScript types alone cannot validate a provider response, stored JSON or a Firestore document.
- Keep account listeners and playback cleanup inside the session keyed by user ID. Test an account switch while requests are pending.

## Check a change

```sh
npm run check
```

This checks formatting, runs the Node tests with `tsx`, checks `src` and `vite.config.ts` with strict TypeScript and builds `dist/`. Use `npm run format` to apply formatting, `npm test` for the tests alone or `npm run typecheck` for compiler feedback. The test scripts are JavaScript and import the TypeScript implementation directly.

For Firestore integration checks, run the [emulator suite](VOID_FEATURES.md#local-checks). The migration preserves the existing document paths, rules and local storage keys.

Before a release, check playback on desktop and mobile with a supported test source. Test native play and pause, switching tracks with a request in flight, a saved queue containing duplicates, and handoff between two devices. Check whether the host provides the manifest, service worker and icons referenced by the client. This repository does not bundle those assets.
