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

## Configure the optional catalogs

The player sends its Firebase ID token to the same-origin `/api/catalog` route. The Node handler verifies the token against `VITE_FIREBASE_PROJECT_ID` using Firebase Admin. It accepts a search query or a SoundCloud track ID. Only the provider modules call the upstream APIs. Search results contain display fields and available Qobuz preview links. SoundCloud playlist URLs are resolved at playback time and stay out of saved queues.

| Where | Values |
| --- | --- |
| Browser and server | `VITE_FIREBASE_PROJECT_ID` for the same Firebase project as the sign-in UI |
| Server only | `SOUNDCLOUD_CLIENT_ID` and `SOUNDCLOUD_CLIENT_SECRET` |
| Server only | `QOBUZ_USER_ID` and `QOBUZ_TOKEN` |

Use `.env.local` during development and configure the variables in the hosting project for each environment where the providers should be enabled. The local Vite server and the Vercel function share the same handler. A static-only host needs a separate Node deployment routed to `/api/catalog`. Missing keys disable only the affected provider.

If private credentials were ever included in a frontend build, rotate them with the provider. Set the replacement values under the server-only names, remove their old `VITE_` entries and redeploy. Never commit the values. Old cached bundles may still contain the previous values.

SoundCloud token refresh and the 90-request-per-minute account limit are local to a running server instance. Use a shared quota if the deployment needs a global limit. The unit tests mock provider responses and require no provider credentials.

## Where to change the app

| Directory | Responsibility |
| --- | --- |
| `src/app` | `Session.tsx` handles authentication and mounts a fresh app per user. `App.tsx` connects the screens, navigation and player. |
| `src/actions` | Song menus, details, sharing, selection, reporting and quality controls |
| `src/domain` | Shared music types, track identity, credits, durations, display helpers and saved account data |
| `src/catalog` | Provider adapters, search, home feed, artist, mood and detail screens |
| `src/library` | Library tabs, playlists, collaboration, sharing, imports, mixes and recaps |
| `src/player` | Queue reducer, playback engine, native controls, lyrics, handoff and listening counters |
| `src/account` | Sign-in UI, settings, plans and account subscriptions |
| `api/catalog.ts` and `server` | Authenticated provider API, token refresh and local Vite middleware |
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

This checks formatting, runs the Node tests with `tsx`, checks the frontend and server with strict TypeScript, builds `dist/` and checks the generated assets for provider credentials. Use `npm run format` to apply formatting, `npm test` for the tests alone or `npm run typecheck` for compiler feedback. The test scripts are JavaScript and import the TypeScript implementation directly.

Every pull request and push to `main` runs the checks above with dummy provider values. A second GitHub Actions job runs the Firestore emulator using a demo project. Neither job needs deployment credentials.

For Firestore integration checks, run the [emulator suite](VOID_FEATURES.md#local-checks). The [release checklist](VOID_FEATURES.md#release-checklist) covers the new Firestore permissions for rooms and issue reports.

Before a release, check playback on desktop and mobile with a supported test source. Test native play and pause, switching tracks with a request in flight, a saved queue containing duplicates, and handoff between two devices. Check whether the host provides the manifest, service worker and icons referenced by the client. This repository does not bundle those assets.
