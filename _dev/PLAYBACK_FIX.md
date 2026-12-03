# PLAYBACK_FIX — "השירים לא מתנגנים"

## Symptom (reproduced in the user's real Chrome via Claude in Chrome)
Clicking play: bottom bar flips to "pause", dock shows a grey empty 16:9 box, time stays 0:00 forever.
IFrame API loaded fine (`YT.Player` exists), iframe created with src `youtube-nocookie.com/embed/<id>?...`, but `onReady` never fired
and the network request for that embed returned **403**. Opening `https://www.youtube-nocookie.com/embed/<id>` directly shows the
Hebrew filter page "נתיב הגן עליך" (a network/content filter on this machine) — also for a famous video (dQw4w9WgXcQ).
No CSP violations (`securitypolicyviolation` listener empty), no console errors, volume 80 / not muted, #yt-host 254x143 visible.

## Root cause
Not CSP / autoplay / volume / size. The `youtube-nocookie.com` embed host is blocked (403) by the content filter on the user's network;
the old code used ONLY that host, and had no failure handling beyond a toast after 15 s, so the user saw a dead grey box.
`www.youtube.com` as the embed host works in the same Chrome (proven: song played, time advanced).

## Changes
- `js/player.js`: default embed host `www.youtube.com`; watchdog (8 s, no onReady) rebuilds the player once on the other host
  (nocookie); if both fail -> `P.blocked` + Hebrew toast; `P.tap` ("press to start") when ready but state stays -1/5 (autoplay blocked);
  exports `retry()`, `kick()`; togglePlay handles both; `?debug=1` exposes `window.__nigunPlayer`.
- `js/ui/bar.js`: overlay `.dock-msg` on the video: "נגן יוטיוב נחסם" + "צפייה ביוטיוב" + "נסו שוב", or "לחצו כדי להתחיל".
- `css/layout.css`: `.dock-video` relative + `.dock-msg` styles (appended).

## Second finding (environmental, not fixable in code)
In this Chrome most videos reach state 3 (buffering) with 0% loaded forever (tested up to 100 s), i.e. the video stream itself is blocked/throttled
by the same network filter; a few videos (shwekey-light-up-the-night, ohad-moskowitz-shelach-malachecha, joey-newcomb-freilach-all-the-time,
fried-ototo, and others) did play. The app now shows an overlay ("הסרטון עדיין לא נטען" + "צפייה ביוטיוב" + "השיר הבא") after ~20 s of no progress.
If the user's filter is configured per video (whitelist), songs must be opened/approved in that filter; on a network without such a filter
(or another device/phone data) the IFrame API plays normally.

## Files to re-upload (only these)
`js/player.js`, `js/ui/bar.js`, `css/layout.css`, `README.md` (optional)

## Evidence / tests (localhost:8080, user's filtered Chrome, 14 artists, one-by-one, 28-40 s each)
| song id | artist | state / time | result |
|---|---|---|---|
| shwekey-light-up-the-night | shwekey | 1 / 5.4s, vol 100, not muted | PLAY |
| ohad-moskowitz-shelach-malachecha | ohad-moskowitz | 1 / 5.7s, vol 100 | PLAY |
| fried-ototo (card click, real user click) | fried | 1, 0:09 -> 0:16 in UI, video frame visible | PLAY |
| joey-newcomb-freilach-all-the-time | joey-newcomb | 3 for 20 s, then 1 / 3.6s | PLAY (slow) |
| fried-mameh, benny-friedman-thinkin-about-thankin, shloime-daskal-bonei, mendy-werdyger-hasimcha, yanky-feder-bzeh-hashaar, lipa-schmeltzer-mizrach, miami-boys-choir-yerushalayim, shmueli-ungar-tata-mama, yeshiva-boys-choir-boorach, abie-rotenberg-journeys-volume-five-preview, mbd-melech | various | 3 (0% loaded, up to 100 s) | STALL -> overlay shown (verified) |

Verified: host fallback (nocookie 403 -> youtube.com played), volume/mute defaults OK, stall overlay and its buttons.
## Not proven / known limits
Full regression list (seek, next/prev, shuffle/repeat, auto-advance, queue ops, shortcuts, mobile layout, bogus-id skip) NOT executed:
the network filter blocks most streams so those flows can't be exercised reliably here. Re-test on an unfiltered connection after upload.
