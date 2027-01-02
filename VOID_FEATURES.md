# Listening features in Void

## Working roadmap

| Phase | Focus | Scope |
| --- | --- | --- |
| [1](https://github.com/CodeSudo/Void/pull/12) | Playlists and player | Playlist tools, customization, recovery, shuffle, gestures, fullscreen lyrics and keyboard shortcuts. |
| [2](https://github.com/CodeSudo/Void/pull/13) | Discovery | Combined search, other versions, filters, regional charts and recommendation controls. |
| [3](https://github.com/CodeSudo/Void/pull/14) | Listening together and one catalog | Optional shared queues, votes, requests, reactions and one search experience across Void. |
| [4](https://github.com/CodeSudo/Void/pull/15) | Interface | A simpler Home, illustrated moods in Search, a section picker in Library and searchable Settings. |
| [5](https://github.com/CodeSudo/Void/pull/15) | Code fixes | Recover interrupted playback, handle offline queue transitions, validate catalog results and improve keyboard navigation. |
| [6](https://github.com/CodeSudo/Void/pull/16) | Search and discovery | Suggestions, spelling help, cross-script search, lyric lookup, result categories, Discover Weekly, Smart Shuffle and saved albums. |
| [7](https://github.com/CodeSudo/Void/pull/17) | Personalization and listening history | Searchable play history, On Repeat, Rediscover, Daylist, playable recaps, music personality, taste controls and explanations. |
| 8 | Social features | Public profiles, follows, Void Blend, taste comparison, opt-in activity, private playlist notes, PNG cards and playlist versions. |

**Phase 8 needs a [Firestore rules update](firestore.rules) before deploying the client.** Existing catalog and Vercel settings work without changes.

## Release checklist

1. Keep the existing Firebase and catalog configuration from `.env.example`. Combined search and the importer use the existing YouTube service at `VITE_YT_API_BASE`. Check that it is configured in both preview and production before building. No Spotify credentials are needed.
2. Compare the **full** `firestore.rules` with the target Firebase project. Preserve project-specific rules. Phase 8 adds profiles, username claims, follows, settings, activity, private notes and version documents. It also updates the existing collaborative group rules. Keep the earlier history and room rules. Run the emulator tests below. Older rules can reject ordinary playlist edits, since creating a version and editing a playlist are now one transaction.
3. Publish the rules to the same project as `VITE_FIREBASE_PROJECT_ID` before releasing the app. In the Firebase console, use Firestore Database → Rules. The CLI alternative, after signing in and verifying the project, is `firebase deploy --only firestore:rules --project YOUR_PROJECT_ID`. That command replaces the project’s Firestore rules.
4. With two preview accounts, verify username lookup, one-way and mutual follows, turning live activity off, and unpublishing. Add a note on a collaborative track and confirm the other account cannot see it. Edit a playlist, preview its prior version and restore it. Confirm the membership and invite settings stay the same.
5. Build and deploy the client through the existing Void hosting workflow. In the preview, play the same recording twice, confirm both plays on another device and remove just one. Verify that a private session adds no history. Verify device switching, listening rooms and collaborative invites on two test accounts. Test saving and reopening a playlist with more than 200 songs. The previous rules block the new `users/{uid}/playlists/{playlistId}/parts/{partId}` path.

JioSaavn and YouTube are the supported music sources. Saved playlists skip entries from unsupported sources. Opening a library does not rewrite its playlist documents.

The new collections are created on first write. Existing personal playlists, share links, likes and lifetime stats keep their original paths. No backfill or server-side jobs are required.

## Using the features

| Feature | Where to find it | Behavior |
| --- | --- | --- |
| Home | For you and Explore | Jump back into recent plays, open a saved collection or try a daily mix. Explore shows regional charts, moods and the full catalog feed in groups of three sections. |
| Customize Home | For you → Customize Home | Show, hide and reorder six sections. Reset restores the defaults. The offline shortcuts and Explore remain available. |
| New releases | For you → New from artists you follow | Check recent songs and albums for the last four artists you followed. Select Check more artists to include four more. Play a song or open an album. |
| Mood mixes | Explore → Mood mixes | Pick a language and mood. Play the mix or open it to review and save it. You can also browse related playlists. Add Mood mixes to For you in Customize Home. |
| Playlist folders | Library → Playlists | Choose New folder and assign playlists with the menu below each cover. Open a folder to rename or remove it. Removing a folder keeps its playlists. Choose By language, By artist or By decade to group playlists automatically. |
| Track transitions | Settings → Track transitions | Gapless playback prepares the next compatible track. Set crossfade from 0 to 12 seconds. A nonzero value blends automatically advanced tracks when the next one is ready. |
| Offline audio | Library → On this device | Add, search, play and remove local audio files. Previous and next follow the list order. |
| Storage | Settings → Offline & storage | Check startup readiness, last library save, sync status and estimated browser usage. Manage local copies and request persistent storage where supported. |
| Song actions | ⋮ on a track, right-click or touch and hold | Save to Liked songs, pick a playlist, play next, append to queue, share, pin, hide or report a song. From a queue or playlist, remove just that occurrence. Use the arrow keys to move, Escape to return and swipe down on the mobile header to close. |
| Song details & lyrics | Song menu | Preview details without changing playback. Timed lines can seek only when that recording is active. Album and contributor links use available catalog IDs or a search. Older saves may lack full credits. |
| Quality | Song menu or Settings → Playback | A device preference for tracks with selectable sources. Auto uses browser connection hints and defaults to 160 kbps without them. Data Saver targets 48 kbps. Best available picks the highest supplied rate. |
| Song radio | Song menu → Start song radio | Start with the selected track and up to 20 suggestions ranked by shared credits, language and album. Settings → Listening enables optional continuation until the available pool runs out. |
| Selection | Song menu → Select songs | Check more tracks and play, queue or add them together to an existing or new playlist. Existing playlists skip duplicates. |
| Library shortcuts | Library → Pinned, Hidden or Smart playlists | Pin songs or playlists, review hidden recommendations and build filters by collection, artist or language. |
| Listening history | Library → History | Find previous plays, filter by date, replay matches and remove one occurrence. |
| Made for you | Library → Made for you or Home → Daily mixes | Open a Daylist, On Repeat or Rediscover. Check your listening badges or change the mix of familiar songs and discoveries. |
| Queue history | Now Playing → Queue | Review and undo up to ten edits from the current session. An Undo action remains available after removing the final track. |
| Private listening | Settings → Listening | Start with an empty queue and separate playback state. End the session to return to the regular saved queue, paused. |
| Listening rooms | Now Playing → Listen together | Start a room, send the link and keep the tab open. A signed-in guest confirms before joining. The host controls track, position, speed and play state. Guests can use Sync now if playback is blocked. Local play, pause, seek or sleep timer expiry leaves the room. |
| Shared queue | Room controls → Enable shared queue | Share the next three songs, take requests and let listeners vote or react. See [Shared queues](#shared-queues). |
| Playback handoff | Home → Continue here | Sign in on both devices. Start playback on the first device, then accept the saved queue on the second. The first player pauses when it receives the new playing session. |
| Daily mixes | Home → Daily mixes | Open a mix to review and save it, or use the play button. Suggestions use recent plays, likes, personal playlists, followed artists and the current catalog. The order rotates daily in local time. A new listener starts with catalog picks. |
| Collaborative playlists | Library → New playlist → Collaborative playlist | The owner can enable a link, close invitations or remove all editors. Members can add and remove songs or leave. Personal playlists also offer **Collaborative copy**. The original stays private. |
| Themes | Settings → Appearance | Choose Light, Dark or System and a preset or custom accent. Preferences are stored in this browser, including on the sign-in screen. |
| Spotify playlist import | Library → Import from Spotify | Select an extracted `Playlist1.json` file or a CSV with track and artist names. Choose up to 10,000 tracks per playlist. Match, review and save one playlist. See [Spotify imports](#spotify-imports). |
| Listening recap | Library → Recaps | Choose a year and either Full year or a month. Review your listening activity and play the ranked songs or open the playlist to save it. The current and longest streaks span all recorded years. |

## Navigation and playback

- **Home** highlights the latest song in **Jump back in**. Select **Play again** or choose from up to three other recent tracks. Use the arrow buttons on a shelf to browse more items without a swipe.
- **Search** offers six illustrated mood shortcuts. You can still use the search field and filters to narrow a mix.
- **Library** shows all fourteen sections in a sidebar on wide screens. On narrow screens, choose **Playlists**, **Liked songs** or **More**. After picking another section, its name replaces **More**. Select it again to switch sections.
- **Settings** lets you browse **Playback**, **Music**, **App** and **Controls** or search across all categories. Try “crossfade” or “storage”. Press Escape in the search field to clear the filter.
- **Now Playing** lets you switch between **Up next** and **Lyrics** with the left and right arrow keys when either tab has focus. Home and End select the first and last tabs.
- If a stream fails, **Retry** reloads the track at its last known position when seeking is supported. If a track ends offline with another track in the queue, Void waits for you to press Play after reconnecting.

## Search and discovery

- Start typing a title or artist for suggestions with artwork. Use the arrow keys and Enter to select one, or Escape to close the list. After three characters and a short pause, Void supplements local suggestions with catalog results. Private listening skips these background lookups. A **Did you mean** suggestion runs a new search only when you choose it.
- **All**, **Songs**, **Artists**, **Albums** and **Playlists** switch between results without repeating the lookup. For a query such as “कुमार सानू”, Void also tries “kumar sanu” and merges duplicate results. Mixed Hindi and English queries work too. The spelling rules cover Devanagari, Bengali, Gurmukhi, Gujarati, Odia, Tamil, Telugu, Kannada and Malayalam. Pronunciations vary, so try another spelling if needed.
- **Search → Find by lyrics** checks phrases against the last 40 lyrics opened in this session. Signing out or switching private listening clears them. Choose a match to search for the title and artist. **Find songs** submits a phrase of 4–160 characters for online lookup where enabled. Local matches still work offline.
- For wider lyric coverage, add `MUSIXMATCH_API_KEY` to the desired Vercel environments and redeploy. Keep the key server-only. The `/api/lyric-search` function verifies the signed-in Firebase user with `VITE_FIREBASE_PROJECT_ID`, sends the phrase to Musixmatch and returns up to eight titles and artists. It limits bursts to 12 requests per account per minute per instance. Without the key, matching stays within this session.
- **Search → Discover Weekly** builds up to 30 songs when opened. The mix refreshes on the first visit each week starting Monday in local time. It uses followed artists, recent listening, liked songs and music languages. Void skips familiar tracks when choosing new picks. The catalog can yield a shorter mix. The week's queries and track IDs stay in this browser per account so available picks keep their order. Private listening skips that storage. Use **Save mix** to keep a playlist.
- **Smart Shuffle** on playlists, mixes and Liked songs adds a suggested track after every three songs when available, or at the end of a shorter list. Look for **Suggested** in **Up next**. Turn off **Shuffle** to drop upcoming suggestions and keep your place. The saved playlist stays unchanged. When there are no candidates, Void uses regular shuffle.
- **Save album** bookmarks the album in **Library → Albums**. On small screens choose **More** first. Saves and removals sync across devices and offline changes retry after reconnecting. With offline library enabled, you can browse saved album details offline. Opening the track list requires a connection. Saving an album does not download audio.
- Search and **Ctrl+K → Search Void** send the query to both configured catalogs in parallel. The first response can appear while the second loads. Void interleaves their rankings in one list without source tabs or badges. If one request fails, the available results stay visible with a retry action. A production build without `VITE_YT_API_BASE` uses only the primary catalog.
- **Other versions** groups matching titles and artist credits. Known language conflicts stay separate. Void prefers playable recordings and ranks originals before variants. Matching versions from different catalogs share a result when lengths differ by at most three seconds or either length is missing. Look here for live recordings, remixes and longer cuts. Classification depends on catalog titles and credits. The song menu also has **Find other versions**.
- **Search → Filters & mixes** accepts a singer or artist, composer, movie or album, language, decade, mood and version. The main search term narrows the mix. Clear the search field first to start from scratch. For a shortcut, type “90s Hindi romantic songs by Kumar Sanu without remixes” in **Describe a mix**, select **Fill filters**, check the fields and select **Build mix**. Other cues include “composed by” and “from the movie”. You can play the results or save one playable recording per group to a playlist.
- Descriptions are interpreted in the browser using a fixed set of cues. The catalogs receive the resulting search terms. Mood guides the lookup. Void checks the other filters against the returned tracks. Results depend on catalog coverage, and videos often lack release dates, language and composer credits.
- **Explore → Regional charts** offers Daily and Weekly views by language. Open a chart to see its songs in chart order. When period information is missing, Void labels other top playlists separately. Availability varies by language.

## Shared queues

1. In **Now Playing → Listen together**, start a room. Copy the link and invite a second signed-in listener. By default only the host controls playback and the queue is private.
2. Select **Enable shared queue** to share the next three song titles and recording IDs. Participants can see **Up next** and react to the current song. Select the same reaction again to remove it.
3. Select **Find a song**, open a result’s menu and choose **Request in room**. This leaves playback alone. Each account can have one pending request and one changeable vote. Select **Withdraw** to cancel your request. Requests sort by votes, then arrival time.
4. The host can use **Play next**, **Add to queue** or **Dismiss**. Void looks up the exact recording before accepting. If the lookup fails, the request stays available. **Pause requests** still allows voting.
5. **Stop sharing → Stop and clear** clears the preview, requests, votes and reactions while everyone stays in sync. **End room** closes the room for guests.

Signed-in people with the room link can read account IDs associated with interactions. The room accepts up to 30 pending requests, 100 voting accounts and 100 reacting accounts. Votes apply to the specific submission. Reactions are tied to the recording. Each listener plays through their own catalog access.

## Friends and sharing

**Library → Friends** is also available from the command palette. A signed-in listener starts without a public profile. Publishing, following and live activity are separate choices.

| Feature | Where to find it | What happens |
| --- | --- | --- |
| Public profile | Friends → Create profile | Choose a unique username of 3–24 letters, digits or underscores. Add an optional avatar and a bio of up to 180 characters. Choose up to four personal playlists. |
| Follow friends | Friends → Search profiles | Enter the full username with or without @, or open a shared profile link. Follow to see that person's featured playlists in Following. Open a playlist and choose Save mix to keep a copy. |
| Void Blend | Open a friend's profile → Open Blend | When both profiles feature music, Void builds a daily mix with up to 30 distinct recordings. Shared songs and each person's unique picks alternate. Open it to play, queue or save. |
| Taste compatibility | Friend's profile | Compare the songs, primary artists and languages both listeners chose to feature. The score is a weighted overlap of distinct sets, with 50% for recordings, 40% for artists and 10% for languages. Missing categories drop out of the calculation. |
| Friend activity | Friends → Edit profile | Turn on live listening for people you follow who also follow you. Select Turn off activity on your profile to stop sharing without republishing. Private sessions and local audio stay out. |
| Playlist notes | Personal or collaborative playlist → song menu → Playlist note | Save, edit or delete a private note of up to 500 characters. Notes use the playlist, recording and occurrence in saved order. Sorting and filtering do not change the target. |
| Music cards | Song menu → Share → Create music card, or Stats / Recaps → Share stats card | Pick a palette and export a 1080 × 1350 PNG. Devices that support file sharing also offer Share card. Images are drawn locally. The recipient sees only what is on the card. |
| Playlist versions | Playlist options → Version history | The owner can preview up to ten previous song or appearance edits, including changes by collaborators and synced offline edits. Restore a version to replace the songs and playlist details. The newly displaced version is saved for undo. A newer edit blocks a stale restore. |

### What other listeners can see

- Anyone signed in with a username or link can open that public profile. Profiles and usernames cannot be listed as a directory. Profile links use `#/profile/username`. Unpublishing or renaming releases the old username, so a link can later point to someone else. Follows use account IDs.
- Publishing shares a snapshot of each selected playlist's name and first 100 tracks. Review your selections before publishing again. Changes or deletions in Library do not automatically change a published snapshot. Unpublish or remove a selection and publish again to withdraw it. Copies already saved by other people remain available to them.
- The public song data includes the catalog identity, title, first artist and language. Playback uses the listener's own catalog access. Unavailable recordings are skipped. Blend and compatibility use only the two public selections. Private plays, notes, email addresses, playlist IDs and media URLs stay out of published snapshots.
- Activity starts off. An opted-in listener sends a current song and a heartbeat every 35 seconds during playback. Pause or stopping playback requests removal. If a tab disappears, the last entry becomes unreadable to friends after 90 seconds. A stale entry can remain stored until cleared or overwritten. Unfollowing in either direction revokes access.
- Private notes are separate from song metadata, playlist versions, exports and shares. They stay keyed to the playlist recording if it is removed and later restored. Remove a note from its menu to delete it.
- Version history begins with the first edit made by an updated client. Restoring keeps current members, invite settings, private notes and sharing links intact. Older clients may edit without recording a version. Deleting a collaborative playlist keeps the existing recovery behavior, which restores a private copy of its last state.

## Listening history and personalization

**Library → History** groups plays by local date. Search for a title, artist, album, language or year. Choose Today, Last 7 days, Last 30 days or an inclusive date range. Play all matches in the displayed order or remove a single occurrence while online. A removal changes history-based picks and leaves other plays, likes, playlists and aggregate recap totals intact.

Void records each confirmed catalog playback start, including separate plays of the same recording. Pausing and resuming, buffering, private listening and playback of files on this device add no new entries. Older accounts keep up to 15 distinct songs from the original profile. Undated entries appear under Earlier. Void cannot reconstruct discarded plays or infer missing timestamps from aggregate rankings.

**Library → Made for you** lets you play a mix immediately or open it to review and save the songs. These mixes respect recommendation exclusions.

| Feature | How Void chooses the music |
| --- | --- |
| On Repeat | Ranks up to 30 recordings by the number of starts in the last 30 local calendar days, including today. A more recent play wins a tie. |
| Rediscover | Favors older repeat plays and saved songs outside the last 30 days. Saved songs without a recorded play can fill remaining places. |
| Daylist | Uses the last 90 days of listening around this time of day, followed artists, music languages, your library and catalog picks. Morning starts at 5 am, afternoon at noon and evening at 5 pm local time. Preview any of the three or let the selection follow the clock. |
| Music personality | Shows your leading language, artist and listening time over 30 days, with play counts. After five dated plays, the share of unique songs determines the Explorer or Repeat listener badge. |

**Library → Recaps** offers Play recap and View playlist for a ranked month or year. To keep a copy, open the playlist and choose Save mix. Void checks the library and available history first, then looks up missing recordings by catalog identity. Unavailable recordings are skipped in rank order. Recaps use the separate qualifying plays described in [Storage and privacy](#storage-and-privacy).

**Settings → Recommendations** offers More familiar, Balanced and More discoveries. They target 80%, 50% or 20% familiar selections in Daylist, Daily mix, mood mixes, radio, autoplay and Smart Shuffle suggestions. Available music can change the actual ratio. On Repeat and recaps keep their ranking. Discover Weekly focuses on new picks.

**Song menu → Why this song?** shows the reason attached to a recommendation, such as a play count, a shared artist or a language preference. You can adjust your taste there too. Explanations stay with the recommended copy in the current session. They are omitted from saved and shared playlists.

## Recommendation controls

- Open **Song menu → Recommendations** to exclude that recording or snooze a credited artist for 30 days. The artist page also has a snooze action. **Playlist options → Exclude playlist from recommendations** covers all current tracks in that personal or collaborative playlist, including matches in likes or recent plays. Adding and removing tracks updates the exclusion.
- These controls apply to personalized mixes, Discover Weekly, Smart Shuffle suggestions, radio and autoplay. Explicit searches, manual playback, existing queues, likes and saved playlists stay available. **Settings → Recommendations** lists the exclusions and expiry dates. Allow songs and playlists or unsnooze an artist at any time.
- Preferences are private to the signed-in account in this browser. They require no new Firestore rules, server jobs or environment variables.

## Personalization and playback

- Home preferences and folder assignments are private to the account in this browser. They work offline. Other collaborators do not see your folders. The former automatic source view falls back to My folders and keeps manual assignments. Older smart playlists keep saved catalog restrictions until you choose **Include all catalog matches** when editing. Automatic groups update as playlists change. A label must cover more than half of the songs. Ties fall under Mixed. Playlists without matching metadata appear under Unknown.
- New releases uses the artist catalog's latest-first results. Dated songs are limited to the last 90 days. When the catalog supplies only a year, Void includes the current year and displays that year. Unreleased, undated and duplicate items are skipped. Results depend on the catalog’s coverage.
- Mood mixes filter out hidden, unavailable and wrong-language songs. They combine a language and mood search with matching named playlists, favor familiar artists and include discoveries. The catalog receives the language and mood query. Personal ranking happens locally.
- Streaks use qualifying listening days on the local calendar. A streak carries through today if you listened yesterday. Previous monthly totals remain visible. Dates and rankings begin with newly counted plays. Monthly rankings keep names for 20 songs and 20 artists. Counters for up to 130 more songs and 80 more artists let later favorites enter the rankings. Older plays missing from saved records cannot be reconstructed. Private sessions and local device files stay out of recaps.
- Gapless mode is enabled by default. Crossfade is off by default. These features reuse a prepared JioSaavn audio element when available. Browsers may introduce a gap due to network conditions, codec padding or playback restrictions. Data-saving connections can skip preparation. Room guests, YouTube and device files keep normal transitions. Pause, seek or skip to interrupt a blend.

## Playlist tools and recovery

- Scroll continuously through playlists, smart playlists and liked songs. For lists over 80 songs, type a song number and select **Jump** to focus that position. The up arrow returns to the top. The number follows the current sort and filters.
- Open a playlist to search its full contents. Search by title, artist, album, language or year. Sort by title, artist, duration, language or last added. Last added reverses saved order because existing lists have no individual creation timestamps. Play matches follows the displayed order and skips unavailable songs. Clear filters or choose Playlist order to return to the full list or original sequence. Sorting leaves the saved order intact.
- **Duplicates** appears for repeated recordings with the same source and ID. The first occurrence stays. Uncheck any intentional repeats before removing the rest. The review covers the whole playlist and uses its saved positions.
- **Playback issues** shows missing stream links and failures from this session. Network interruptions and browser autoplay restrictions alone do not flag songs for repair. Open **Find replacement** there or from any saved song’s menu. Void searches by title and artist and automatically tries the second catalog if needed. Edit the query, review the choices and confirm the replacement. This changes one saved position. The playing queue is independent.
- **Playlist options → Edit playlist** changes the name, description, cover and accent. The owner controls these fields in a collaborative playlist. Choose a JPEG, PNG or WebP up to 8 MB. Void crops and re-encodes the image locally to a square JPEG with a 100,000-character data URL limit. Only that reduced image is stored alongside the playlist. Members and anyone who can view an open group invitation can see its cover. Standard share links still contain the playlist name and the song snapshot.
- **Playlist options → Delete** moves a personal playlist to **Library → Recently deleted**. Restore it within 30 days of the server timestamp. A deleted collaborative playlist loses its invitations and membership immediately. Only the owner can restore a private copy. Separate read-only share links remain active until stopped. Deletions made before this feature was installed cannot be recovered.
- Firestore enforces the recovery deadline. Void cleans up expired data when the account is next online in the app. Cleanup checks the original timestamp again to protect a list restored elsewhere. Bulk edits, replacement, customization and recovery require a connection and completed offline sync. Basic offline editing still works as described below.

## Player and keyboard controls

- Shuffle creates a visible play order with one turn per distinct source and track ID before intentional repeats. Toggling it during playback keeps the played prefix. Next, the mini player, media keys, preloading and crossfade follow the same queue. Repeat off reaches the queue end, where optional autoplay can continue. Turning shuffle off restores the remaining original order if the queue has not been manually edited or reloaded.
- Swipe left or right over the dock title or mini player artwork to skip or go back. Swipe up to expand. The volume knob, seek bar and queue retain their own gestures. Now Playing uses blurred artwork for color and respects reduced motion.
- Open **Lyrics → Fullscreen lyrics** or press **L**. Change text size with A− and A+ from 20 to 56 px. Tap the number between them to reset to 32 px. The size is saved on this device. Timed lines support seeking. Escape returns to the lyrics panel.
- Select **Retry** in Now Playing after an interruption to resume at the last saved position. When a lower bitrate is available for the same recording, select it to retry once at that quality. The saved preference stays the same.
- Press **?** outside a text field to find available keyboard shortcuts. Start a song to see playback commands.
- **Ctrl+K** or **⌘K** opens Quick commands. Use arrows and Enter to choose a playlist, song, device file or action. Catalog searches only run when selected. Press **/** to focus search, **Q** for the queue, **S** for shuffle, **R** for repeat, **Space** for playback, **N/P** for next or previous, **M** to mute, left/right to seek and up/down to adjust volume. Playback keys leave editable fields and other dialogs alone.

## Offline startup and storage

1. Sign in online and open Settings on the device you want to use. Wait for **Offline startup → Ready** and a library save timestamp. Use the browser's install action or Add to Home Screen. If the installed app has separate storage, sign in and wait for the first save there too.
2. In **Library → On this device**, choose files you own or have permission to download and play offline. Void copies them into this browser. Audio format support depends on the browser. Keep your original files.
3. Stay signed in, disconnect, close Void and open it again. Try a saved file. Browse liked songs, saved albums, followed artists and personal playlists. The cover cache holds up to 80 images from supported public artwork hosts. Streaming, search, collaboration and deleting entire playlists need a connection.
4. Like or unlike a song, create a personal playlist or change its tracks. Edits are saved by account. Reconnection triggers replay while Void is open. If the app is closed, it syncs the next time you open it online. Conflicting edits pause the queue. Review them under **Offline & storage** before retrying or discarding a change.

The player never downloads streaming audio for offline listening. Local files and filenames stay on this device. Library copies remain in the browser after sign-out. On shared devices, let pending edits sync, turn off **Keep a library copy** and remove saved audio before signing out. Artwork is shared within the browser and can be cleared separately. Clearing site data or browser storage eviction can remove unsynced edits and files.

## Spotify imports

1. In **Library → Import from Spotify**, select an extracted playlist JSON or CSV file of up to 20 MB. Choose one playlist and set its name. Void skips unsupported entries such as podcasts. If more than 10,000 valid tracks remain, reduce the playlist size or select another playlist. Direct Spotify links and Spotify sign-in are unsupported.
2. Void automatically tries the second configured catalog when the first search fails or returns no playable title and artist match. Matching sends title and artist queries to the services. The export file stays in your browser.
3. Choose **Match**. Void searches up to three titles at once and saves progress after every 25 distinct title and artist pairs. Choose **Minimize** to browse while matching. Keep the tab open for work to continue. **Pause** also saves completed results from the current batch. If you close the tab, sign in to the same account in the same browser and choose **Resume import** to return to your last checkpoint.
4. Choose **Show unmatched** to narrow the review or **Show all** to return to all titles. Select an alternative, mark a song to skip, or choose **Retry unmatched** to run automatic matching again. Retrying preserves your selections and explicit skips. Void skips repeats by default. Select **Keep repeated songs** to restore their original positions.
5. **Save** creates one personal playlist in export order with only the selected tracks. The share link includes at most the first 200 tracks. The existing 200-song limit still applies to collaborative playlists.

## Storage and privacy

- **Profiles** use `profiles/{uid}` and atomic username claims in `handles/{handle}`. Settings, follows and notes use `users/{uid}/social/settings`, `users/{uid}/following/{target}` and `users/{uid}/playlistNotes/{playlist}/entries/{entry}`. Only the account can list its follows. A followed account can read the individual relationship. Rules check mutual access and opt-in for `activity/{uid}`.
- **Versions** use each playlist or group's `versions` subcollection. Large playlists reuse immutable parts across retained versions. Parts are removed after their last reference ages out. Budget for additional writes when editing and reads when previewing versions or viewing friends.
- **Song links** contain a compact catalog reference, recording ID and title. Older links with an explicit source still open. Void looks up that same ID when the listener opens the link. Provider search results, regional availability, browser autoplay policies and network delays can affect availability or synchronization. Each device uses its own catalog access.
- **Rooms** store the current track identity, host UID, playback state, position, speed and server timestamp at `listeningRooms/{id}`. Only the host can control playback, enable sharing or end a room. The optional `social` field stores the preview and account-keyed interactions on the same document. Guest actions cannot extend the room lifetime or move playback. Signed-in link holders can read it while fresh. The host sends changes and a 15-second heartbeat. Ending a room deletes its document. A closed tab or network failure may leave a document behind. After two minutes without an update, guests lose access. Expiry does not delete stored data.
- **Reports** go to `songReports/{id}`. Signed-in clients can create a report with an account ID, song identity, reason, optional note and server timestamp. Review reports through the Firebase admin console. No external messaging service is involved.
- **Listening history** stores timestamps and compact catalog metadata in private `users/{uid}/listeningHistory/{pageId}` documents. Each device groups up to 64 plays per page within a UTC day. A start writes one field with a stable ID for retries. On startup the client requests pages covering the last 30 local days. Opening History, Made for you or Recaps loads older pages on demand. Account storage and read costs grow with listening activity. There is no automatic expiry.
- **Offline history** keeps up to 30 distinct recent songs per account for a cold start. IndexedDB holds pending plays for retry after reconnecting. Full history, removal and streaming require a connection. Clearing site data can discard unsynced plays.
- **Device preferences** for taste balance, pins, song and playlist exclusions, artist snoozes, smart playlist rules and autoplay are scoped to the signed-in account in local storage. Clearing browser storage removes them. Likes, playlists and dated history use the existing account data.
- **Private sessions** skip Void playback history, search history, listening stats, recaps, saved queue changes and device handoff. Rooms are unavailable. Explicit actions such as saving, sharing or reporting still work. Provider requests and ad counts still occur.


- **Devices** uses `users/{uid}/sessions/current`. Sync starts enabled and can be switched off per account and browser in Settings → Devices. Turning it off stops sync on that device. The last saved session can still be available to the account on other devices.
- The queue window holds up to 60 tracks around the current position, including duplicate entries, repeat and shuffle settings. Playback saves a checkpoint every 20 seconds and after actions such as seeking or pausing. A second device starts at the last saved position. Handoff requires a connection. The existing local resume queue is independent.
- **Collaborative playlists** use `groups/{id}`. Each group holds up to 30 members including its owner and up to 200 songs. Invites start closed. Anyone signed in with the open link can read the playlist and member account IDs and choose to join. Closing the link preserves current members. Reopening reuses the same link. Removing all editors closes invitations. Only the owner can delete the group. Existing read-only links in `shares` remain separate.
- **Import drafts** use IndexedDB for one draft per account in this browser. Drafts contain titles, artist names, search results and review choices. Saving or discarding clears the draft. When browser storage is unavailable, matching can continue in memory. Clearing site data removes saved progress.
- **Personal playlists** keep their original document path. Large playlists use an ordered list of private part IDs on that document. Each part contains at most 200 tracks and 400 KiB of encoded metadata. Void stages the parts before publishing the playlist. Loading a large playlist incurs additional Firestore reads. Existing inline playlists need no backfill.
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

The last command runs a local Firestore emulator with the `demo-void-qa` project. It checks username ownership, opt-in activity, follow permissions, private notes, collaborative version access, stale restores, retained playlist parts, private history reads and writes, repeated plays, retry safety, individual deletion, page limits, concurrent album saves and removals, invite and membership changes, real-time delivery, owner controls, account isolation, session handoff, concurrent recap updates, room broadcasts, shared queue permissions, voting and reaction limits, stale room permissions, write-only reports and existing read-only shares. It also saves and reloads 10,000 mixed-source tracks, checks edits and stale writes, tests customization permissions, archived playlist conflicts and recovery before and after expiry, and verifies cleanup and owner-only part access. The test refuses to run without an emulator host.
