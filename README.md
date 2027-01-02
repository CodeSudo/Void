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

## Configure music sources

Void presents JioSaavn and YouTube as [one catalog](VOID_FEATURES.md#search-and-discovery). The JioSaavn search endpoint is configured in `src/catalog/api.ts`. Set `VITE_HOME_API` for the production home feed and `VITE_YT_API_BASE` to your YouTube search service. Local development uses the home proxy in `vite.config.ts`.

For **Search → Find by lyrics**, session matches work without extra configuration. To enable online song identification, set `MUSIXMATCH_API_KEY` on the server in Vercel and redeploy. Keep it out of the `VITE_` namespace. See [Search and discovery](VOID_FEATURES.md#search-and-discovery) for the lookup limits and privacy details.

[Friends and sharing](VOID_FEATURES.md#friends-and-sharing) covers profiles, following, Void Blend, taste matches, live activity, playlist notes, music cards and version history. **Publish the updated [Firestore rules](firestore.rules) before deploying Phase 8.** The app writes a version as part of each playlist edit. An older ruleset can block those edits. See the [release checklist](VOID_FEATURES.md#release-checklist). No new Vercel variables are required.

[Listening history and personalization](VOID_FEATURES.md#listening-history-and-personalization) adds a searchable play log, Made for you mixes, badges, playable recaps and controls for recommendations. Before releasing Phase 7, merge and publish the owner-only `users/{uid}/listeningHistory/{pageId}` rule from [firestore.rules](firestore.rules) in your Firebase project. No new Vercel environment variables are needed.

To use [shared listening queues](VOID_FEATURES.md#shared-queues), publish the updated `listeningRooms` rules following the [release checklist](VOID_FEATURES.md#release-checklist). See the [working roadmap](VOID_FEATURES.md#working-roadmap) for the current phases.

See [playlist search, cleanup, customization and recovery](VOID_FEATURES.md#playlist-tools-and-recovery) and [player controls and shortcuts](VOID_FEATURES.md#player-and-keyboard-controls). Deploy the updated Firestore rules before rolling out 30-day recovery and collaborative playlist customization.

The [Spotify importer](VOID_FEATURES.md#spotify-imports) accepts up to 10,000 tracks per playlist. The default search tries JioSaavn first and uses the YouTube service for missing matches. Make sure `VITE_YT_API_BASE` is set for each Vercel environment. Publish the updated Firestore rules before releasing large playlist storage.

Keep private configuration on the server. The browser build exposes only the public configuration prefixes in `vite.config.ts`.

[Personalization and playback](VOID_FEATURES.md#personalization-and-playback) covers artist releases, language and mood mixes, Home customization, folders, monthly recaps, streaks and track transitions. These use the existing catalog and private annual Firestore records.

## Where to change the app

| Directory | Responsibility |
| --- | --- |
| `src/app` | `Session.tsx` handles authentication and mounts a fresh app per user. `App.tsx` connects the screens, navigation and player. |
| `src/actions` | Song menus, details, sharing, selection, reporting and quality controls |
| `src/domain` | Shared music types, track identity, credits, durations, display helpers and saved account data |
| `src/catalog` | Provider adapters, search, home feed, artist, mood and detail screens |
| `src/social` | Friends, public profile snapshots, activity, taste comparison, Blend and PNG cards |
| `src/library` | Library tabs, playlists, collaboration, sharing, imports, mixes and recaps |
| `src/offline` | Account-specific IndexedDB storage, edit replay, local audio and storage controls |
| `src/player` | Queue reducer, playback engine, native controls, lyrics, handoff and listening counters |
| `src/account` | Sign-in UI, settings, plans and account subscriptions |
| `src/platform` | Firebase initialization, browser installation and payment integrations |
| `src/ui` and `src/styles` | Reusable controls, dialogs, appearance and CSS |

Start each change in the feature that owns it. Keep reusable data transformations independent of React. The standalone server handlers `home.js`, `_lib.js` and `verify.js` are outside the frontend build.

### Playback and account data

- Use `trackKey` or `sameTrack` for provider-aware identity. Missing sources in older saves default to Saavn. For queue edits, use the index to identify one occurrence of a repeated track.
- Change the queue and its selected index together in `src/player/queue.ts`. Derive the current song from that pair.
- Define catalog capabilities in `src/catalog/catalog.ts` and keep provider requests in `src/catalog/providers.ts`. The shared resolver checks both the catalog and recording ID. An unavailable optional provider is skipped during combined searches.
- Use `TrackList` for long song lists. The render callback receives a position in the complete displayed order. Use the original playlist index for notes, repairs and removals.
- Validate external data at the point of entry. TypeScript types alone cannot validate a provider response, stored JSON or a Firestore document.
- Keep account listeners and playback cleanup inside the session keyed by user ID. Test an account switch while requests are pending.

## Check a change

```sh
npm run check
```

The same command runs on pull requests and pushes to main. It runs client linting, Prettier, the Node tests, strict TypeScript, a production build and checks of the generated assets for private configuration and offline coverage. The linter uses the installed TypeScript parser to flag explicit `any`, debug statements, unsafe JSX, dynamic code execution and async callbacks in synchronous array methods. Run it separately with `npm run lint`. Use `npm run format` to apply formatting, `npm test` for the tests alone or `npm run typecheck` for compiler feedback. The test scripts are JavaScript and import the TypeScript implementation directly.

Every pull request and push to `main` runs the checks above with dummy private values. A second GitHub Actions job runs the Firestore emulator using a demo project. Neither job needs deployment credentials.

For Firestore integration checks, run the [emulator suite](VOID_FEATURES.md#local-checks). The [release checklist](VOID_FEATURES.md#release-checklist) covers the new Firestore permissions for private playlist parts, rooms and issue reports.

Before a release, check playback on desktop and mobile with a supported test source. Test native play and pause, switching tracks with a request in flight, a saved queue containing duplicates, and handoff between two devices. Test an [offline restart](VOID_FEATURES.md#offline-startup-and-storage) on the same HTTPS origin used to install the app. The production build generates `dist/sw.js` from `scripts/sw.js` and bundles the web manifest and install icons. No separate PWA hosting settings or environment variables are needed.

For the disconnected browser test, set `CHROME_BIN` to your Chrome executable and run `npm run check`. GitHub Actions runs this automatically on Linux. The test uses a signed-in fixture, silent audio and the built service worker. It opens a 10,000-song playlist at phone and desktop widths, verifies the number of mounted rows stays bounded and plays from deep in the sorted list. Library, search, settings, artist, mood and detail screens load separately. Their production chunks are included in the offline cache. The Firestore emulator tests exercise the real sync transactions separately.
