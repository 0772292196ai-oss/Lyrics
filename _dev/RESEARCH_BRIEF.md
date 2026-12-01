# RESEARCH BRIEF — shared by all catalog-research agents (READ FULLY, it is mandatory)

## 1. The project (context)
A clean, organized, Hebrew (RTL) static website named **"ניגון"** — a catalog + web player for **Haredi / Hasidic music**, hosted on GitHub Pages. Songs are **official YouTube embeds only** (we never host audio/video). The site (owned by another agent) reads `data/catalog.json`, which is generated from "shards" (`data/shards/<name>.json`) that YOU produce for your segment. The site shows: songs, artists, albums, playlists, categories, a dedicated page per song/artist/album/playlist. The user (Hebrew speaker, not a developer) wants a high-quality, trustworthy catalog: **every row must be real, verified, and correctly attributed.** Quality beats quantity.

Several research agents work IN PARALLEL on different segments (listed in §10). Each owns only its own files (§9). You never wait for the others.

## 2. Hard rules (violating any = failure)
1. **Never invent or guess a YouTube video ID.** Only add an ID you literally saw inside a WebSearch result URL during this session (`watch?v=<11 chars>`, `youtu.be/<id>`, `/embed/<id>`). Copy it character by character. Every ID is then machine-verified by `tools/build_shard.py`.
2. Do not scrape YouTube/other sites with scripts (against ToS). Discovery = the **WebSearch** tool only (it is a deferred tool: load it first with ToolSearch query `select:WebSearch`). Tip learned by the lead: `WebSearch` with `allowed_domains: ["youtube.com"]` returns ~8–10 `watch?v=` links per query; without that filter you almost never get video IDs. For discography/album/year facts use WebSearch WITHOUT the domain filter (Wikipedia, Discogs, MusicBrainz, Apple Music/Spotify public pages, artist/label sites). Use mode "standard" by default, "extended" for hard/niche facts.
3. **Do not use hngn.co.il** (a friend's site) as a data source at all — no browsing, no scraping.
4. Never download audio/video/binaries. Never run `git commit/push`. Never touch GitHub/Cloudflare/Google dashboards. No personal data anywhere. Write only inside `C:\Users\2222\Pictures\New folder` (scratch files: your scratchpad dir).
5. Every file you create must be small (< 1 MB). The user uploads the repo through the GitHub web UI (25 MB/file limit).
6. Be polite to the verification service: `build_shard.py` already throttles; never run more than one verification process at a time; never loop requests yourself.
7. Windows + Python 3.15 (UTF-8 mode). **Write Hebrew files with the Write tool** (UTF-8). Do NOT create Hebrew text via PowerShell redirection (`>`, `Set-Content`, `echo`) — encoding corruption.

## 3. Scope policy — "Haredi only"
INCLUDE: Hasidic music of all courts (Belz, Ger, Vizhnitz, Bobov, Modzitz, Skver, Satmar, Chabad, Breslov, Karlin-Stolin…), Hasidic/"Chassidish" pop singers, Yeshivish/Litvish, Haredi Sephardi/Mizrahi, Haredi children's/boys' choirs, Yiddish songs, wordless niggunim, chazzanut, Shabbat zemirot, wedding/mitzvah dances, kumzitz, **vocal/a-cappella ("ווקאלי")**, holiday songs, "בוידעם" nostalgic classics.
EXCLUDE: secular/mainstream Israeli pop; "religious-pop"/dati-leumi/hardal crossover artists unless clearly a Haredi-world staple; modern-Orthodox acts; AI-generated music channels; DJ remix/mashup uploads by non-artists; content unsuitable for a Haredi audience; non-Jewish content; and (default policy) **female solo vocals** (kol isha). When unsure → do NOT add the row; log it in `_dev/needs-review-<name>.md` with a one-line reason (artist, song, why borderline).

## 4. Data-quality rules
* **Official first.** Prefer the artist's own channel, the label/production-studio channel, or YouTube "Artist – Topic" auto-channels. A fan re-upload is allowed ONLY when no official upload exists — and then add the comment `# fan-upload` on the line above the row (comment lines start with `#`).
* **Single songs only.** Skip: "full album", "פול אלבום", mixes, medleys > ~10 min, "set"/"סט", "mix"/"מיקס", "1 hour", compilations, live-streams, lyric-video spam, reaction videos, covers by unknown channels, remixes by non-artists. (A short dance medley/"מחרוזת" ≤ ~10 min by the artist is fine, kind `dance`.)
* **Attribution check (do it yourself):** after each build, open `data/shards/<name>.json` and compare every song's `verified.ytTitle` / `verified.ytChannel` with the artist(s) you assigned. If the YouTube title names different performers, fix `artistIds` (creating the missing artist) or drop the row. (Known past mistake: a song credited to one singer while the video title named three other singers.)
* **Titles.** `title` = the name people use, in Hebrew letters for Hebrew/Yiddish songs, original script for English songs. `titleEn` = **Latin-letters transliteration/English title, ASCII only, non-empty** (it is used to build the song's URL id; if empty the id falls back to the video id). No `|` characters anywhere.
* **Artists.** `id` = lower-case ASCII slug `first-last` (e.g. `benny-friedman`); `name` Hebrew; `nameEn` standard English; `aliases` = comma-separated spelling variants (Hebrew/Yiddish/Latin, nicknames) used by the search; `type` ∈ solo|choir|group|composer; `tags` = main category ids. **Before creating an artist, search `_dev/specs/artists.tsv`, every `_dev/specs/*.artists.tsv`, and `data/shards/*.json` for an existing id/name/alias and REUSE it** (artists defined by other segments can be referenced directly by id).
* `year` = release year of the song/video if reliably known (YouTube upload year of an official upload is acceptable), else leave empty. Never guess.
* **Albums**: only when reliable (artist discography page/Wikipedia/Discogs/Apple Music). Album `id` slug `artist-album`, `title` as on the cover, `year` if known. A song gets `albumId` only if it truly belongs to that album. An album is emitted only if ≥1 of its songs is in your shard (aim for albums with ≥3 tracks).
* **Featured**: mark ≤ 5 of your most iconic/popular songs per shard with `1` in the last column.
* **Categories (ids)** — style/court/kind: `chassidic`(חסידי) `contemporary`(עכשווי) `litvish`(ליטאי/ישיבתי) `chabad`(חב"ד) `breslov`(ברסלב) `modzitz`(מודזיץ) `sephardi`(ספרדי) `boidem`(בוידעם — nostalgic classics) `vocal`(ווקאלי) `kids`(ילדים ומקהלות) `nigunim`(ניגונים) `chazzanut`(חזנות); occasions: `kumzitz` `shabbat`(שבת וזמירות) `wedding`(חתונה וריקודים) `holidays`(חגים) `chanukah` `yerushalayim`(ירושלים וגאולה). Each song: ≥1 non-occasion category + the occasions that really apply. If you need a category that does not exist, do NOT invent one — log the idea in your needs-review file.
* **kind** ∈ `studio` (music video / studio audio), `live` (concert/event), `vocal` (no instruments; also add category `vocal`), `instrumental`, `kids`, `nigun` (wordless niggun), `chazzanut`, `dance`.

## 5. Spec files you write (all under `_dev/specs/`, UTF-8, `|`-separated, `#` = comment, no header row)
```
<name>.artists.tsv    id|name(he)|nameEn|aliases(comma)|type|tags(comma)
<name>.tsv            ytid|title|titleEn|artistIds(comma)|categories(comma)|occasions(comma)|kind|year|albumId|featured
<name>.albums.tsv     id|title|artistIds(comma)|year
<name>.playlists.tsv  id|title|description|ytid1,ytid2,ytid3,...      (ytids must be rows of <name>.tsv)
```
Examples (from the existing catalog):
```
fried|אברהם פריד|Avraham Fried|אברהם פריד,Fried,Avrohom Fried|solo|chassidic,contemporary
IflySX8GGJg|שלום עליכם ומעין|Shalom Aleichem & Me'eyn|fried|chassidic|shabbat|studio||fried-album-x|1
```
(columns 9 `albumId` and 10 `featured` are optional; empty = nothing). Playlists: **curated mood/theme lists built only from your own verified songs**, ids prefixed with your segment name (e.g. `hasidic-pop-us-upbeat`), Hebrew title + a one-sentence Hebrew description, 8–25 songs each; make 2–4 per shard.

## 6. The loop (build often, in small batches)
1. Read: this brief, `_dev/specs/artists.tsv`, other `*.artists.tsv`, `data/shards/*.json` (avoid duplicates — a youtubeId that already exists elsewhere is silently ignored at merge time, wasting your effort).
2. For each sub-area of your segment: WebSearch → note candidates (artist, song, ID, channel) → append rows with the Write/Edit tool → every ~12–15 rows run:
   `python tools/build_shard.py <name>`
   It verifies every ID (YouTube oEmbed / noembed fallback), prints `DROPPED` (404 = not found/not embeddable), `ERROR` (spec mistakes — fix them), `WARN`, and writes `data/shards/<name>.json` (only referenced artists/albums are emitted). Verification results are cached, re-runs are cheap.
3. Check attribution (§4) in `data/shards/<name>.json`; fix or drop.
4. Test your shard in isolation, then the whole catalog:
   `python tools/merge_shards.py --only <name> --out _dev/tmp/<name>.json` then `python tools/validate_catalog.py _dev/tmp/<name>.json` (must say `errors 0`);
   then refresh the real catalog (safe to run concurrently): `python tools/merge_shards.py` and `python tools/validate_catalog.py`. If the validator reports errors that come from ANOTHER segment's data, do not touch it — mention it in your final report.
5. Update your progress file (§8) after every build.
6. Repeat until your targets are met or you run out of reliable material. Stop adding when quality drops; do not pad.

## 7. Targets per segment (verified, after merge)
≥ 45 songs (aim 60), ≥ 8 artists where the segment is artist-based, ≥ 4 albums with ≥ 3 tracks where reliably known, 2–4 curated playlists, `featured` ≤ 5. Finish within roughly 60–90 minutes of work; deliver incrementally (build early so partial progress is visible and usable).

## 8. Progress protocol (mandatory — the lead reads this file at any time)
Maintain `_dev/PROGRESS-<name>.md` (replace the whole file each update): `updated: <Get-Date -Format s>` · percent (songs verified / target) · current sub-area · counts (songs/artists/albums/playlists in your shard, rows dropped, rows skipped) · checklist of sub-areas ([x]/[ ]) · issues. Update after every build_shard run and at least every ~10 tool calls. Also keep `_dev/needs-review-<name>.md` (borderline artists/songs, ideas for missing categories, fan-uploads, suspicious attributions you could not resolve).

## 9. Files you may write (and nothing else)
`_dev/specs/<name>*.tsv` · `data/shards/<name>.json` (only via build_shard) · `_dev/verify-cache-<name>.json` (automatic) · `_dev/PROGRESS-<name>.md` · `_dev/needs-review-<name>.md` · `_dev/tmp/*` · running `python tools/merge_shards.py`. Never edit `data/catalog.json` by hand, `data/base.json`, `tools/*`, `js/*`, `css/*`, `index.html`, other segments' files, or `_dev/specs/artists.tsv`.

## 10. Segments (to avoid overlap — stay in your lane; if a famous artist belongs mainly to another lane, skip them)
1. `hasidic-pop-us` — mainstream Hasidic/Yiddish-English pop (USA/UK): Avraham Fried, Mordechai Ben David, Shwekey, Benny Friedman, Lipa, Beri Weber, Mordechai Shapiro, Baruch Levine, Shloime Daskal, Yoeli Falkowitz, Michoel Pruzansky, Yitzchok Fuchs, Moshe Mendlowitz, Yossi Green compositions…
2. `israeli-haredi` — Israeli Haredi/Hasidic singers, mostly Hebrew: e.g. Moshe Klein, Shmulik Sukkot, Kobi Brumer, Aharele Samet, Dudi Kalish, Motty Steinmetz, Yoely Davidovich, Pinny Einhorn, Shmuel Klein… (verify who is clearly Haredi; borderline → needs-review).
3. `courts-nigunim` — Chabad/Breslov/Belz/Ger/Vizhnitz/Bobov/Modzitz/Skver/Karlin niggunim (mostly wordless, kind `nigun`/`instrumental`), singers/composers of court music (e.g. Modzitz: Ben Zion Shenker…), Chabad niggunim collections (single niggunim only, no hour-long sets).
4. `litvish-boidem-chazzanut` — Litvish/Yeshivish artists, "Journeys" (Abie Rotenberg) and other beloved 70s–2000s classics (boidem), chazzanut/cantorial classics.
5. `kids-choirs` — boys' choirs and children's music: Miami Boys Choir, Yeshiva Boys Choir, Pirchei, Malchus, Neranen, Yedidim (kids), Uncle Moishy-type children's songs, Haredi children's songs.
6. `vocal-acapella` — vocal/a-cappella (no instruments; Omer/Three Weeks): vocal albums and acapella choirs/groups (Yedidim, Shira, YBC vocal, etc.) — songs with `kind=vocal`, category `vocal`.
7. `sephardi-haredi` — Haredi Sephardi/Mizrahi singers, piyyutim, bakashot, Moroccan/Syrian/Yemenite-Haredi liturgical-style songs, Shabbat Sephardi songs.
8. `holidays-shabbat-wedding` — songs for Chanukah, Purim, Pesach, Sukkot, Shavuot, High Holidays/Yamim Noraim, Shabbat zemirot, wedding/chuppah songs & dances, kumzitz songs — by Haredi artists (any artist, but check duplicates with segments 1–7 first).

## 11. Final message (Hebrew, ≤ 250 words)
Counts (songs/artists/albums/playlists), dropped/skipped rows, notable borderline items (from needs-review), unresolved validator errors (and whose they are), what remains un-researched in your lane, and anything the lead must decide. Do not claim anything you did not verify.
