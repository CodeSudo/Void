# Listening features in Void

## Release checklist

1. Keep the existing Firebase and catalog configuration from `.env.example`. The importer uses the same search providers as the app. It needs no Spotify credentials.
2. Compare `firestore.rules` with the rules in the target Firebase project. Preserve any unrelated project rules. Run the emulator checks below before publishing the combined rules.
3. Publish the rules to the same project as `VITE_FIREBASE_PROJECT_ID` before releasing the app. In the Firebase console, use Firestore Database → Rules. The CLI alternative, after signing in and verifying the project, is `firebase deploy --only firestore:rules --project YOUR_PROJECT_ID`. That command replaces the project’s Firestore rules.
4. Build and deploy the client through the existing Void hosting workflow. Verify device switching and collaborative invites on two test accounts. Deploying the web bundle alone leaves the new Firestore paths unavailable with the previous rules.

The new collections are created on first write. Existing personal playlists, share links, likes and lifetime stats keep their original paths. No backfill or server-side jobs are required.

## Using the features

| Feature | Where to find it | Behavior |
| --- | --- | --- |
| Playback handoff | Home → Continue here | Sign in on both devices. Start playback on the first device, then accept the saved queue on the second. The first player pauses when it receives the new playing session. |
| Daily mixes | Home → Daily mixes | Open a mix to review and save it, or use the play button. Suggestions use recent plays, likes, personal playlists, followed artists and the current catalog. The order rotates daily in local time. A new listener starts with catalog picks. |
| Collaborative playlists | Library → New playlist → Collaborative playlist | The owner can enable a link, close invitations or remove all editors. Members can add and remove songs or leave. Personal playlists also offer **Collaborative copy**. The original stays private. |
| Themes | Settings → Appearance | Choose Light, Dark or System and a preset or custom accent. Preferences are stored in this browser, including on the sign-in screen. |
| Spotify playlist import | Library → Import from Spotify | Select an extracted `Playlist1.json` file or a CSV with track and artist names. Choose a playlist and a catalog, match songs, review or change choices, then save. |
| Listening recap | Library → Year in review | Choose a year to see time listened, plays, monthly totals, top songs and artists. Only new qualifying listens are counted. Old lifetime totals have no per-play dates. |

## Storage and privacy

- **Devices** uses `users/{uid}/sessions/current`. Sync starts enabled and can be switched off per account and browser in Settings → Devices. Turning it off stops sync on that device. The last saved session can still be available to the account on other devices.
- The queue window holds up to 60 tracks around the current position, including duplicate entries, repeat and shuffle settings. Playback saves a checkpoint every 20 seconds and after actions such as seeking or pausing. A second device starts at the last saved position. Handoff requires a connection. The existing local resume queue is independent.
- **Collaborative playlists** use `groups/{id}`. Each group holds up to 30 members including its owner and up to 200 songs. Invites start closed. Anyone signed in with the open link can read the playlist and member account IDs and choose to join. Closing the link preserves current members. Reopening reuses the same link. Removing all editors closes invitations. Only the owner can delete the group. Existing read-only links in `shares` remain separate.
- **Import** reads a file of up to 20 MB locally. After you start matching, only title and artist queries are sent to the chosen search service. Void stores the tracks you approve in a personal playlist. The import accepts exported metadata, skips unsupported entries such as podcasts and splits lists into parts of up to 200 tracks. Apple Music results are previews. There is no direct Spotify URL or account connection.
- **Recaps** use `users/{uid}/years/{year}`. A play counts after 30 seconds or half the playable duration of a shorter track. Pauses and buffering do not advance the counter. Yearly writes use transactions to preserve updates from other devices. Artist and track rankings use the existing bounded counters. Skipped tracks and offline writes that fail to reach Firestore can leave gaps.
- All sync, membership and recap operations use Firestore reads and writes. Check usage during rollout, especially the 20-second playback checkpoints and real-time listeners.

## Local checks

Run from the repository root. The [frontend checks](README.md#check-a-change) run the formatter check, tests, type checker and production build. The separate integration package keeps the Firebase CLI and emulator tooling out of the client dependencies. The emulator suite was tested with Node 24 and Java 21.

```sh
npm ci
npm run check
npm --prefix integration install
npm --prefix integration test
```

The last command runs a local Firestore emulator with the `demo-void-qa` project. It checks invite and membership changes, real-time delivery, owner controls, account isolation, session handoff, concurrent recap updates and existing read-only shares. The test refuses to run without an emulator host.
