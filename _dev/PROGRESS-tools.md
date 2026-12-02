updated: 2026-12-02 | 95% | tools & data-quality

Catalog: 493 songs, 102 artists, 20 albums, 34 playlists (27 auto), blocklist 4
Attribution: ok 477, weak 1, unrecognized-channel 11, suspicious 4
Duplicates: song clusters 13, artist clusters 0, album 0, playlist 0, same video in 2 shards 2
Embed failures: not measured here (YouTube is blocked in the in-app browser) - user runs tools/embed_check.html, see tools/README.md

## Checklist
- [x] tools/audit_attribution.py (tuned; swap test: 144/147 detected as suspicious)
- [x] tools/check_dupes.py
- [x] tools/check_size.py (warnings exit 0)
- [x] data/blocklist.json + merge_shards.py support (tested)
- [x] tools/embed_check.html + tools/apply_embed_report.py (--serve autosave) - written, run by the user
- [x] tools/auto_playlists.py (idempotent)
- [x] tools/build_all.py
- [x] tools/README.md
- [ ] repeated watch rounds (stopped on lead's instruction; run python tools/build_all.py any time)

## Open items
suspicious: moshe-mendlowitz-arukah, moshe-yess-yismach-moshe, miami-boys-choir-zachreini, miami-boys-choir-birchas-habayis
song dupe clusters: _dev/audit/dupes.md
