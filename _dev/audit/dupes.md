# Duplicate report

generated 2026-12-01T23:23:06 - sources: catalog, data/shards, _dev/specs

- artist clusters: 0 (high 0), id conflicts: 0
- song clusters (same title+artist, different video): 10; same video in several shards/specs: 1
- album duplicates: 0; playlist near-duplicates: 0

## Artists - probably the same person under different ids

(none)

### Same artist id defined with different names

(none)

## Songs - same title + first artist under different youtubeIds

(Different kinds - studio vs live, album version vs single - can be legitimately different recordings: review before dropping.)

- **keep benny-friedman-yesh-tikvah-track** (r23JVV0vUDQ)
  - benny-friedman-yesh-tikvah-track | יש תקווה (אלבום) | r23JVV0vUDQ | studio | catalog | channel: Benny Friedman - Topic (official)
  - benny-friedman-yesh-tikvah | יש תקווה | PIPCHjFC9yk | studio | catalog | channel: MostlyMusicVideos
- **keep miami-boys-choir-yerushalayim** (GNGH6E7-pFQ)
  - miami-boys-choir-yerushalayim | ירושלים | GNGH6E7-pFQ | kids | catalog | channel: Yerachmiel Begun & The Miami Boys Choir (official)
  - miami-boys-choir-yerushalayim-moshiach-album | ירושלים (משיח) | LCZeIfkfxY8 | kids | shard:kids-choirs | channel: The Miami Boys Choir - Topic (official)
- **keep yeshiva-boys-choir-shabichi-ybc-iii** (ASGUt49arbE)
  - yeshiva-boys-choir-shabichi-ybc-iii | שבחי | ASGUt49arbE | kids | shard:kids-choirs | channel: The Yeshiva Boys Choir - Topic (official)
  - yeshiva-boys-choir-shabechi | שבחי | o3NdyguxwFo | kids | catalog | channel: ISRAELSHALOMISRAEL7
- **keep miami-boys-choir-the-simcha-song-live-1997** (8y0DQ3U1UlM)
  - miami-boys-choir-the-simcha-song-live-1997 | The Simcha Song (Live 1997) | 8y0DQ3U1UlM | live | shard:kids-choirs | channel: Yerachmiel Begun & The Miami Boys Choir (official)
  - miami-boys-choir-the-simcha-song | The Simcha Song | lyeZzDsxsAE | kids | shard:kids-choirs | channel: The Miami Boys Choir - Topic (official)
- **keep miami-boys-choir-light-up-the-nights** (MxacREIhVwY)
  - miami-boys-choir-light-up-the-nights | Light Up the Nights | MxacREIhVwY | kids | shard:kids-choirs | channel: The Miami Boys Choir - Topic (official)
  - miami-boys-choir-light-up-the-nights-live | Light Up the Nights (Live) | orGQspg1Mpw | live | shard:kids-choirs | channel: Yerachmiel Begun & The Miami Boys Choir (official)
- **keep hasidic-pop-us.tsv:6** (9z-ySxKN-Dw)
  - hasidic-pop-us.tsv:6 | אבא אל תבכה (קליפ) | 9z-ySxKN-Dw | studio | spec:hasidic-pop-us.tsv | channel: 
  - hasidic-pop-us.tsv:2 | אבא אל תבכה | i9R72YpPq10 | studio | spec:hasidic-pop-us.tsv | channel: 
- **keep hasidic-pop-us.tsv:16** (Y89b1bCgyDA)
  - hasidic-pop-us.tsv:16 | משיח | Y89b1bCgyDA | studio | spec:hasidic-pop-us.tsv | channel: 
  - hasidic-pop-us.tsv:20 | משיח | kXHc8KRyGjE | studio | spec:hasidic-pop-us.tsv | channel: 
- **keep hasidic-pop-us.tsv:21** (-b9KhGmjEU0)
  - hasidic-pop-us.tsv:21 | שמע בני | -b9KhGmjEU0 | studio | spec:hasidic-pop-us.tsv | channel: 
  - hasidic-pop-us.tsv:17 | שמע בני | 3UAoxt0O7bA | studio | spec:hasidic-pop-us.tsv | channel: 
- **keep hasidic-pop-us.tsv:24** (-cLeROFRWqc)
  - hasidic-pop-us.tsv:24 | אשרינו | -cLeROFRWqc | studio | spec:hasidic-pop-us.tsv | channel: 
  - hasidic-pop-us.tsv:25 | אשרינו | Mbjzo-sTO90 | studio | spec:hasidic-pop-us.tsv | channel: 
- **keep hasidic-pop-us.tsv:33** (1EuNo_74uDc)
  - hasidic-pop-us.tsv:33 | אשת חיל (שנקר) | 1EuNo_74uDc | studio | spec:hasidic-pop-us.tsv | channel: 
  - hasidic-pop-us.tsv:34 | אשת חיל (וולדנר) | a_0mkxf9zPI | studio | spec:hasidic-pop-us.tsv | channel: 

### Same youtubeId listed in several shards/spec files (merge keeps the first)

- 5oAbhwC8LZI: shard:holidays-shabbat-wedding:ari-goldwag-chanukah-light, spec:hasidic-pop-us.tsv:hasidic-pop-us.tsv:68, spec:holidays-shabbat-wedding.tsv:holidays-shabbat-wedding.tsv:3

## Albums - same title for the same artist under different ids

(none)

## Playlists - near duplicates

(none)
