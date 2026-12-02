# Duplicate report

generated 2026-12-02T19:21:10 - sources: catalog, data/shards, _dev/specs

- artist clusters: 2 (high 2), id conflicts: 1
- song clusters (same title+artist, different video): 17; same video in several shards/specs: 3
- album duplicates: 0; playlist near-duplicates: 3

## Artists - probably the same person under different ids

| confidence | ids | canonical (recommended) | shared names | sources |
|---|---|---|---|---|
| high | baruch-vizel, baruch-weisel | **baruch-vizel** | ברוכ ויזל | catalog; shard:new-releases; shard:vocal-acapella; spec:new-releases.artists.tsv; spec:vocal-acapella.artists.tsv |
| high | motty-vizel, motty-weisz | **motty-vizel** | ויזל מוטי, מוטי ויזל | catalog; shard:israeli-haredi; shard:vocal-acapella; spec:israeli-haredi.artists.tsv; spec:vocal-acapella.artists.tsv |

Fix: keep the canonical id, move the other ids' songs to it in the spec rows, and add the other names to its aliases.

### Same artist id defined with different names

- freilach-band: 'פריילעך בנד' vs 'להקת פריילאך' (spec:holidays-shabbat-wedding.artists.tsv)

## Songs - same title + first artist under different youtubeIds

(Different kinds - studio vs live, album version vs single - can be legitimately different recordings: review before dropping.)

- **keep benny-friedman-yesh-tikvah-track** (r23JVV0vUDQ)
  - benny-friedman-yesh-tikvah-track | יש תקווה (אלבום) | r23JVV0vUDQ | studio | catalog | channel: Benny Friedman - Topic (official)
  - benny-friedman-yesh-tikvah | יש תקווה | PIPCHjFC9yk | studio | catalog | channel: MostlyMusicVideos
- **keep miami-boys-choir-yerushalayim** (GNGH6E7-pFQ)
  - miami-boys-choir-yerushalayim | ירושלים | GNGH6E7-pFQ | kids | catalog | channel: Yerachmiel Begun & The Miami Boys Choir (official)
  - miami-boys-choir-yerushalayim-moshiach-album | ירושלים (משיח) | LCZeIfkfxY8 | kids | catalog | channel: The Miami Boys Choir - Topic (official)
- **keep belz-chassidim-belz-niggun-simcha-veyizku** (vxrVacyyXrU)
  - belz-chassidim-belz-niggun-simcha-veyizku | ניגון שמחה - בעלזא (ויזכו) | vxrVacyyXrU | nigun | catalog | channel: Jewish Channel
  - belz-chassidim-belz-niggun-simcha-zemiros-shabbos-2 | ניגון שמחה - בעלזא (זמירות שבת 2) | wid_Xd77qOU | nigun | catalog | channel: Jewish Channel
- **keep shwekey-im-eshkachech-yerushalayim** (S_qCXuA78gQ)
  - shwekey-im-eshkachech-yerushalayim | אם אשכחך ירושלים | S_qCXuA78gQ | studio | catalog | channel: ארז הראל - צילום ועריכת וידאו
  - holidays-shabbat-wedding.tsv:87 | אם אשכחך ירושלים | WluKHsQjubk | studio | spec:holidays-shabbat-wedding.tsv | channel: 
- **keep shwekey-eishes-chayil-shenker** (1EuNo_74uDc)
  - shwekey-eishes-chayil-shenker | אשת חיל (שנקר) | 1EuNo_74uDc | studio | catalog | channel: Yaakov Shwekey - Topic (official)
  - shwekey-eishes-chayil-waldner | אשת חיל (וולדנר) | a_0mkxf9zPI | studio | catalog | channel: Yaakov Shwekey - Topic (official)
- **keep benny-friedman-mishenichnas-adar** (QXLWMz4KpJg)
  - benny-friedman-mishenichnas-adar | משנכנס אדר | QXLWMz4KpJg | studio | catalog | channel: Benny Friedman - Topic (official)
  - benny-friedman-mishenichnas-adar-venohapoch | משנכנס אדר (ונהפוך) | X18y5gKz9tc | studio | catalog | channel: Benny Friedman - Topic (official)
- **keep benny-friedman-layehudim-mbd-tune** (AvuC8_rDlY8)
  - benny-friedman-layehudim-mbd-tune | ליהודים (נוסח מרדכי בן דוד) | AvuC8_rDlY8 | studio | catalog | channel: Benny Friedman - Topic (official)
  - benny-friedman-layehudim-shenker-tune | ליהודים (נוסח שנקר) | N0WGIB4wgSw | studio | catalog | channel: Benny Friedman - Topic (official)
- **keep shwekey-menucha-vesimcha-bobov** (POl5blFYGkI)
  - shwekey-menucha-vesimcha-bobov | מנוחה ושמחה (בובוב) | POl5blFYGkI | studio | catalog | channel: Yaakov Shwekey - Topic (official)
  - shwekey-menucha-vesimcha-shenker | מנוחה ושמחה (שנקר) | ZCBBzNHuO_w | studio | catalog | channel: Yaakov Shwekey - Topic (official)
  - shwekey-menucha-vesimcha-carlebach | מנוחה ושמחה (קרליבך) | bRKS8RJJ-2U | studio | catalog | channel: Yaakov Shwekey - Topic (official)
  - shwekey-menucha-vesimcha-traditional | מנוחה ושמחה (מסורתי) | utr6sdQ3M_0 | studio | catalog | channel: Yaakov Shwekey - Topic (official)
- **keep shwekey-shalom-aleichem-glazerson** (6Sv_PQRRU4E)
  - shwekey-shalom-aleichem-glazerson | שלום עליכם (גלזרזון) | 6Sv_PQRRU4E | studio | catalog | channel: Yaakov Shwekey - Topic (official)
  - shwekey-shalom-aleichem-chabad | שלום עליכם (חב"ד) | FKk2vrEekp4 | studio | catalog | channel: Yaakov Shwekey - Topic (official)
  - shwekey-shalom-aleichem-goldfarb | שלום עליכם (גולדפרב) | ck6MgJdXHkQ | studio | catalog | channel: Yaakov Shwekey - Topic (official)
- **keep miami-boys-choir-the-simcha-song-live-1997** (8y0DQ3U1UlM)
  - miami-boys-choir-the-simcha-song-live-1997 | The Simcha Song (Live 1997) | 8y0DQ3U1UlM | live | catalog | channel: Yerachmiel Begun & The Miami Boys Choir (official)
  - miami-boys-choir-the-simcha-song | The Simcha Song | lyeZzDsxsAE | kids | catalog | channel: The Miami Boys Choir - Topic (official)
- **keep miami-boys-choir-light-up-the-nights** (MxacREIhVwY)
  - miami-boys-choir-light-up-the-nights | Light Up the Nights | MxacREIhVwY | kids | catalog | channel: The Miami Boys Choir - Topic (official)
  - miami-boys-choir-light-up-the-nights-live | Light Up the Nights (Live) | orGQspg1Mpw | live | catalog | channel: Yerachmiel Begun & The Miami Boys Choir (official)
- **keep miami-boys-choir-yavo** (HsCngH9rHbo)
  - miami-boys-choir-yavo | יבוא | HsCngH9rHbo | vocal | catalog | channel: The Miami Boys Choir - Topic (official)
  - miami-boys-choir-yovoh | יבוא | b-O7r2nTGxA | kids | catalog | channel: The Miami Boys Choir - Topic (official)
- **keep yeshiva-boys-choir-shabichi-ybc-iii** (ASGUt49arbE)
  - yeshiva-boys-choir-shabichi-ybc-iii | שבחי | ASGUt49arbE | kids | catalog | channel: The Yeshiva Boys Choir - Topic (official)
  - yeshiva-boys-choir-shabechi | שבחי | o3NdyguxwFo | kids | shard:songs1 | channel: ISRAELSHALOMISRAEL7
- **keep dedi-graucher-sim-shalom** (iccJbWL_JYI)
  - dedi-graucher-sim-shalom | שים שלום | iccJbWL_JYI | studio | catalog | channel: גל פז - gal paz
  - dedi-graucher-sim-shalom-2 | שים שלום (2) | gZkwKt786pM | studio | shard:litvish-boidem-chazzanut | channel: Drew Alyeshmerni
- **keep helfgot-kol-nidrei-helfgot** (8jJR2ComADo)
  - helfgot-kol-nidrei-helfgot | כל נדרי | 8jJR2ComADo | chazzanut | catalog | channel: בית הספר למוסיקה יהודית
  - helfgot-kol-nidrei-with-itzhak-perlman | כל נדרי (עם יצחק פרלמן) | vOzmq887oKE | chazzanut | catalog | channel: ItzhakPerlmanVEVO
- **keep holidays-shabbat-wedding.tsv:83** (cS7ZMt-IC8o)
  - holidays-shabbat-wedding.tsv:83 | מחרוזת שבת | cS7ZMt-IC8o | studio | spec:holidays-shabbat-wedding.tsv | channel: 
  - fried-shabbat-medley | מחרוזת שבת | QSGwsOY4Sms | live | catalog | channel: Chabad Telethon
- **keep holidays-shabbat-wedding.tsv:69** (lhLRpJUGL54)
  - holidays-shabbat-wedding.tsv:69 | אוי חנוכה | lhLRpJUGL54 | studio | spec:holidays-shabbat-wedding.tsv | channel: 
  - holidays-shabbat-wedding.tsv:70 | אוי חנוכה (בהופעה) | nPT_R8pE9aM | live | spec:holidays-shabbat-wedding.tsv | channel: 

### Same youtubeId listed in several shards/spec files (merge keeps the first)

- 7TN7NJJy8l8: catalog:beri-weber-mechadesh, shard:hasidic-pop-us:beri-weber-mechadesh, shard:new-releases:beri-weber-mechadesh, spec:hasidic-pop-us.tsv:hasidic-pop-us.tsv:41, spec:new-releases.tsv:new-releases.tsv:20
- dX7y8fbahrU: catalog:shwekey-shabbos, shard:new-releases:shwekey-shabbos, shard:songs2:shwekey-shabbos, spec:new-releases.tsv:new-releases.tsv:24, spec:songs2.tsv:songs2.tsv:33
- w5adXAmJUow: catalog:shwekey-all-week-shabbos, shard:new-releases:shwekey-all-week-shabbos, shard:songs2:shwekey-all-week-shabbos, spec:new-releases.tsv:new-releases.tsv:22, spec:songs2.tsv:songs2.tsv:35

## Albums - same title for the same artist under different ids

(none)

## Playlists - near duplicates

- israeli-haredi-emuna / sephardi-haredi-emuna: same id apart from the segment prefix -> keep israeli-haredi-emuna
- israeli-haredi-hits / kids-choirs-hits: same id apart from the segment prefix -> keep kids-choirs-hits
- sephardi-haredi-shabbat / vocal-acapella-shabbat: same id apart from the segment prefix -> keep vocal-acapella-shabbat
