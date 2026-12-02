# כלי הקטלוג של "ניגון" / Catalog tools

כל הכלים כאן הם סקריפטי Python (ספרייה סטנדרטית בלבד, בלי התקנות). הם בונים את `data/catalog.json` מתוך "שברי" מחקר,
בודקים אותו, ומוצאים שירים בעייתיים. **אין צורך להריץ אותם כדי שהאתר יעבוד** — הם רק לתחזוקת הקטלוג.

## בדיקת סרטונים שלא ניתן לנגן (בדפדפן שלך) — הוראות בעברית

סרטון יוטיוב יכול להיות מוסתר, נמחק, או שהבעלים חסם הטמעה. הדפדפן הפנימי של הכלי לא מגיע ליוטיוב, לכן הבדיקה נעשית אצלך:

1. פתח טרמינל (PowerShell) בתיקיית הפרויקט והרץ: `python -m http.server 8082 --bind 127.0.0.1`
2. בדפדפן פתח: `http://localhost:8082/tools/embed_check.html` (חייב http — לא לפתוח את הקובץ ישירות).
3. לחץ **Start**. הדף בודק כל סרטון בנגן אחד (כ-10 שניות לכל היותר לסרטון) ומציג טבלה עם ירוק/אדום.
   * בדיקה מקוצרת: `?skipOk=1` מדלג על סרטונים שכבר נמצאו תקינים בדוח קודם; `?ids=קוד1,קוד2` בודק רק אותם.
4. בסיום לחץ **download JSON** — יורד הקובץ `embed-report.json`. שמור אותו ב-`_dev/audit/embed-report.json`.
   (חלופה: `python tools/apply_embed_report.py --serve 8082` במקום השרת הרגיל, ופתח את הכתובת עם `?auto=1&autosave=1` — הדוח יישמר לבד.)
5. לחץ **Re-check non-ok** (או פתח עם `?retry=1`) כדי לאשר פעם שנייה סרטונים שנכשלו ב-timeout.
6. הרץ: `python tools/apply_embed_report.py` — הסרטונים השבורים נוספים ל-`data/blocklist.json`.
   אם יותר מ-30% נכשלים באותו קוד, הכלי עוצר (כנראה בעיית רשת, לא בעיית סרטונים).
7. הרץ `python tools/build_all.py` — הקטלוג נבנה מחדש בלי הסרטונים החסומים.

חסימה ידנית של סרטון: הוסף את קוד היוטיוב (11 תווים) ל-`"ids"` ב-`data/blocklist.json`, והסבר קצר ב-`"notes"`.
מחיקה מהרשימה מחזירה את השיר בבנייה הבאה.

---

## Pipeline

```
_dev/specs/<segment>*.tsv --(build_shard.py: verifies every id via YouTube oEmbed)--> data/shards/<segment>.json
data/base.json + data/shards/*.json --(merge_shards.py, minus data/blocklist.json)--> data/catalog.json
catalog.json --(auto_playlists.py)--> + "auto-*" playlists --> validate / dupes / attribution / size checks
```

| tool | purpose |
|---|---|
| `build_shard.py <name>` | spec TSV files -> `data/shards/<name>.json`, verifies each YouTube id (404 dropped) |
| `merge_shards.py` | base + shards -> `data/catalog.json` (dedupe by youtubeId, drops orphans, applies the blocklist) |
| `auto_playlists.py` | idempotent `auto-*` playlists: `auto-new`, `auto-featured`, `auto-cat-<id>` (>= 8 songs), `auto-artist-<id>` (top 12 artists, >= 8 songs). Curated playlists untouched |
| `validate_catalog.py` | schema / reference integrity (`errors 0` required) |
| `check_dupes.py` | duplicate artists (same person, different ids), songs (same title + artist, different video), albums, playlists -> `_dev/audit/dupes.md` with a recommended canonical id |
| `audit_attribution.py` | does the verified YouTube title/channel name the credited artist? levels ok / weak / unrecognized-channel / suspicious -> `_dev/audit/attribution.md/.json` (`--strict` exits 1 on suspicious) |
| `check_size.py` | exit 1 if any deployable file > 5 MB; prints largest files, per-folder counts, warns above 100 files per folder (GitHub web upload: 25 MB per file, ~100 files per batch). Warnings never change the exit code |
| `embed_check.html` | browser checker of real embeddability (see above); not linked from the site |
| `apply_embed_report.py` | embed report -> `data/blocklist.json`; `--serve` = local server with autosave |
| `build_all.py` | the whole chain in one command, compact summary, exit 1 on merge/validate/size failure |
| `verify_youtube.py` | oEmbed check of single ids (`ID ...` or `--all`) |

## How to add songs
1. Add rows to `_dev/specs/<segment>.tsv` (`ytid|title|titleEn|artistIds|categories|occasions|kind|year|albumId|featured`), new artists to `<segment>.artists.tsv`.
   Format details: docstring of `build_shard.py` and `_dev/RESEARCH_BRIEF.md`.
2. `python tools/build_shard.py <segment>`
3. `python tools/build_all.py`, then read `_dev/audit/attribution.md` and `_dev/audit/dupes.md`.

## How to rebuild
`python tools/build_all.py` (`-v` for full output, `--no-merge` to only re-run checks). Never edit `data/catalog.json` by hand —
it is overwritten by the merge. `auto_playlists.py` must run after every merge (build_all does it).

## How to block a broken video
* Automatically: run the embed checker (above) and `python tools/apply_embed_report.py` (`--dry` previews, `--prune` un-blocks ids that are OK again).
* Manually: add the 11-character id to `data/blocklist.json` -> `{"ids": ["..."], "notes": {"...": "reason"}}`, then `python tools/build_all.py`.
  Blocked songs disappear from the catalog and from every playlist; shards and specs stay untouched.

## Attribution audit rules (short)
Text = YouTube title + channel, normalised like `js/hebrew.js` (niqqud/quotes removed, final letters folded, lowercase).
A credited artist matches when a full name / nameEn / alias (2+ words, or an explicit alias >= 4 letters) appears as whole tokens,
in any order, with Hebrew one-letter prefixes tolerated; "<Artist> - Topic" channels match naturally. Only part of the name = weak.
Nothing matches but the song title does = unrecognized-channel (label / fan upload). Nothing matches and another catalog
artist is named (or the title is absent too) = suspicious. Add missing spellings to the artist's aliases to remove false alarms.
