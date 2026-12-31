# Listening features in Void

## Release checklist

1. Keep the existing Firebase and catalog configuration from `.env.example`. The importer uses the same search providers as the app. It needs no Spotify credentials.
2. Compare `firestore.rules` with the rules in the target Firebase project. Preserve any unrelated project rules. Run the emulator checks below before publishing the combined rules.
3. Publish the rules to the same project as `VITE_FIREBASE_PROJECT_ID` before releasing the app. In the Firebase console, use Firestore Database → Rules. The CLI alternative, after signing in and verifying the project, is `firebase deploy --only firestore:rules --project YOUR_PROJECT_ID`. That command replaces the project’s Firestore rules.
4. Build and deploy the client through the existing Void hosting workflow. Verify device switching, listening rooms and collaborative invites on two test accounts. Deploying the web bundle alone leaves the new Firestore paths unavailable with the previous rules.

JioSaavn and YouTube are the supported music sources. Saved playlists skip entries from unsupported sources. Opening a library does not rewrite its playlist documents.

The new collections are created on first write. Existing personal playlists, share links, likes and lifetime stats keep their original paths. No backfill or server-side jobs are required.

## Using the features

| Feature | Where to find it | Behavior |
| --- | --- | --- |
| Song actions | ⋮ on a track, right-click or touch and hold | Save to Liked songs, pick a playlist, play next, append to queue, share, pin, hide or report a song. From a queue or playlist, remove just that occurrence. Use the arrow keys to move, Escape to return and swipe down on the mobile header to close. |
| Song details & lyrics | Song menu | Preview details without changing playback. Timed lines can seek only when that recording is active. Album and contributor links use available catalog IDs or a search. Older saves may lack full credits. |
| Quality | Song menu or Settings → Playback | A device preference for tracks with selectable sources. Auto uses browser connection hints and defaults to 160 kbps without them. Data Saver targets 48 kbps. Best available picks the highest supplied rate. |
| Song radio | Song menu → Start song radio | Start with the selected track and up to 20 suggestions ranked by shared credits, language and album. Settings → Listening enables optional continuation until the available pool runs out. |
| Selection | Song menu → Select songs | Check more tracks and play, queue or add them together to an existing or new playlist. Existing playlists skip duplicates. |
| Library shortcuts | Library → Pinned, Hidden, Smart playlists or Recent | Pin songs or playlists, review hidden recommendations, build filters by source, artist, language and service, or see when you last played each of the latest 15 songs. Earlier plays without timestamps stay undated. |
| Queue history | Now Playing → Queue | Review and undo up to ten edits from the current session. An Undo action remains available after removing the final track. |
| Private listening | Settings → Listening | Start with an empty queue and separate playback state. End the session to return to the regular saved queue, paused. |
| Listening rooms | Now Playing → Listen together | Start a room, send the link and keep the tab open. A signed-in guest confirms before joining. The host controls track, position, speed and play state. Guests can use Sync now if playback is blocked. Local play, pause, seek or sleep timer expiry leaves the room. |
| Playback handoff | Home → Continue here | Sign in on both devices. Start playback on the first device, then accept the saved queue on the second. The first player pauses when it receives the new playing session. |
| Daily mixes | Home → Daily mixes | Open a mix to review and save it, or use the play button. Suggestions use recent plays, likes, personal playlists, followed artists and the current catalog. The order rotates daily in local time. A new listener starts with catalog picks. |
| Collaborative playlists | Library → New playlist → Collaborative playlist | The owner can enable a link, close invitations or remove all editors. Members can add and remove songs or leave. Personal playlists also offer **Collaborative copy**. The original stays private. |
| Themes | Settings → Appearance | Choose Light, Dark or System and a preset or custom accent. Preferences are stored in this browser, including on the sign-in screen. |
| Spotify playlist import | Library → Import from Spotify | Select an extracted `Playlist1.json` file or a CSV with track and artist names. Choose a playlist and a catalog, match songs, review or change choices, then save. |
| Listening recap | Library → Year in review | Choose a year to see time listened, plays, monthly totals, top songs and artists. Only new qualifying listens are counted. Old lifetime totals have no per-play dates. |

## Storage and privacy

- **Song links** contain the provider, catalog ID and title. Void looks up that same ID when the listener opens the link. Provider search results, regional availability, browser autoplay policies and network delays can affect availability or synchronization. Each device uses its own catalog access.
- **Rooms** store the current track identity, host UID, playback state, position, speed and server timestamp at `listeningRooms/{id}`. Only the host can change or end a room. Signed-in link holders can read it while fresh. The host sends changes and a 15-second heartbeat. Ending a room deletes its document. A closed tab or network failure may leave a document behind. After two minutes without an update, guests lose access. Expiry does not delete stored data.
- **Reports** go to `songReports/{id}`. Signed-in clients can create a report with an account ID, song identity, reason, optional note and server timestamp. Review reports through the Firebase admin console. No external messaging service is involved.
- **Device preferences** for pins, hidden recommendations, smart playlist rules and autoplay are scoped to the signed-in account in local storage. Clearing browser storage removes them. Likes, playlists and dated history use the existing account data.
- **Private sessions** skip Void playback history, search history, listening stats, recaps, saved queue changes and device handoff. Rooms are unavailable. Explicit actions such as saving, sharing or reporting still work. Provider requests and ad counts still occur.


- **Devices** uses `users/{uid}/sessions/current`. Sync starts enabled and can be switched off per account and browser in Settings → Devices. Turning it off stops sync on that device. The last saved session can still be available to the account on other devices.
- The queue window holds up to 60 tracks around the current position, including duplicate entries, repeat and shuffle settings. Playback saves a checkpoint every 20 seconds and after actions such as seeking or pausing. A second device starts at the last saved position. Handoff requires a connection. The existing local resume queue is independent.
- **Collaborative playlists** use `groups/{id}`. Each group holds up to 30 members including its owner and up to 200 songs. Invites start closed. Anyone signed in with the open link can read the playlist and member account IDs and choose to join. Closing the link preserves current members. Reopening reuses the same link. Removing all editors closes invitations. Only the owner can delete the group. Existing read-only links in `shares` remain separate.
- **Import** reads a file of up to 20 MB locally. After you start matching, only title and artist queries are sent to the chosen search service. Void stores the tracks you approve in a personal playlist. The import accepts exported metadata, skips unsupported entries such as podcasts and splits lists into parts of up to 200 tracks. There is no direct Spotify URL or account connection.
- **Recaps** use `users/{uid}/years/{year}`. A play counts after 30 seconds or half the playable duration of a shorter track. Pauses and buffering do not advance the counter. Yearly writes use transactions to preserve updates from other devices. Artist and track rankings use the existing bounded counters. Skipped tracks and offline writes that fail to reach Firestore can leave gaps.
- All sync, membership and recap operations use Firestore reads and writes. Check usage during rollout, especially the 20-second playback checkpoints and real-time listeners.

## Local checks

Run from the repository root. The [frontend checks](README.md#check-a-change) run the formatter check, tests, type checker and production build. The separate integration package keeps the Firebase CLI and emulator tooling out of the client dependencies. The emulator suite was tested with Node 24 and Java 21.

```sh
npm ci
npm run check
npm --prefix integration ci
npm --prefix integration test
```

The last command runs a local Firestore emulator with the `demo-void-qa` project. It checks invite and membership changes, real-time delivery, owner controls, account isolation, session handoff, concurrent recap updates, room broadcasts, stale room permissions, write-only reports and existing read-only shares. The test refuses to run without an emulator host.
