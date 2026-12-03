# Duplicate report

generated 2026-12-03T14:11:36 - sources: catalog, data/shards, _dev/specs

- artist clusters: 5 (high 1), id conflicts: 0
- song clusters (same title+artist, different video): 25; same video in several shards/specs: 8
- album duplicates: 0; playlist near-duplicates: 3

## Artists - probably the same person under different ids

| confidence | ids | canonical (recommended) | shared names | sources |
|---|---|---|---|---|
| high | bobov-chassidim, bobov-choir | **bobov-choir** | bobover | spec:courts-nigunim.artists.tsv |
| medium | avi-piamenta, yossi-piamenta | **avi-piamenta** | פיאמנטה | spec:courts-nigunim.artists.tsv |
| medium | shwekey, yosef-chaim-shwekey | **shwekey** | shweky | catalog; shard:hasidic-pop-us; shard:holidays-shabbat-wedding; shard:new-releases; shard:songs1; shard:songs2 |
| medium | yehuda-green, yossi-green | **yehuda-green** | green | catalog; shard:hasidic-pop-us; shard:vocal-acapella; spec:hasidic-pop-us.artists.tsv |
| medium | yingerlich-choir, zingerlich-choir | **yingerlich-choir** | yingerlich | catalog; shard:new-releases; shard:vocal-acapella; spec:new-releases.artists.tsv; spec:vocal-acapella.artists.tsv |

Fix: keep the canonical id, move the other ids' songs to it in the spec rows, and add the other names to its aliases.

### Same artist id defined with different names

(none)

## Songs - same title + first artist under different youtubeIds

(Different kinds - studio vs live, album version vs single - can be legitimately different recordings: review before dropping.)

- **keep benny-friedman-yesh-tikvah-track** (r23JVV0vUDQ)
  - benny-friedman-yesh-tikvah-track | יש תקווה (אלבום) | r23JVV0vUDQ | studio | catalog | channel: Benny Friedman - Topic (official)
  - benny-friedman-yesh-tikvah | יש תקווה | PIPCHjFC9yk | studio | catalog | channel: MostlyMusicVideos
- **keep shwekey-yerushalayim-shwekey** (-d4SKYPHbqo)
  - shwekey-yerushalayim-shwekey | ירושלים | -d4SKYPHbqo | studio | catalog | channel: Yaakov Shwekey - Topic (official)
  - shwekey-cry-no-more | ירושלים (Cry No More) | C7ruAmWfb4A | studio | catalog | channel: Project Productions
- **keep miami-boys-choir-yerushalayim** (GNGH6E7-pFQ)
  - miami-boys-choir-yerushalayim | ירושלים | GNGH6E7-pFQ | kids | catalog | channel: Yerachmiel Begun & The Miami Boys Choir (official)
  - miami-boys-choir-yerushalayim-moshiach-album | ירושלים (משיח) | LCZeIfkfxY8 | kids | catalog | channel: The Miami Boys Choir - Topic (official)
- **keep mbd-yerushalayim** (guEjUZZJtYM)
  - mbd-yerushalayim | ירושלים | guEjUZZJtYM | studio | catalog | channel: Mordechai Ben David - Topic (official)
  - holidays-shabbat-wedding.tsv:157 | ירושלים (קומזיץ) | OIDKEWWbC1M | live | spec:holidays-shabbat-wedding.tsv | channel: 
- **keep belz-chassidim-belz-niggun-simcha-veyizku** (vxrVacyyXrU)
  - belz-chassidim-belz-niggun-simcha-veyizku | ניגון שמחה - בעלזא (ויזכו) | vxrVacyyXrU | nigun | catalog | channel: Jewish Channel
  - belz-chassidim-belz-niggun-simcha-zemiros-shabbos-2 | ניגון שמחה - בעלזא (זמירות שבת 2) | wid_Xd77qOU | nigun | catalog | channel: Jewish Channel
- **keep pirchei-yerushalayim-choir-pirchei-yerushalayim** (e1bz6Fkv45Q)
  - pirchei-yerushalayim-choir-pirchei-yerushalayim | פרחי ירושלים | e1bz6Fkv45Q | kids | catalog | channel: JewishLife
  - expand-groups.tsv:49 | פרחי ירושלים | ig9TpHyKWyY | kids | spec:expand-groups.tsv | channel: 
- **keep ari-hill-sukkah-le-video** (QjQcbeqONrw)
  - ari-hill-sukkah-le-video | סוכל'ה (קליפ) | QjQcbeqONrw | studio | catalog | channel: ארי היל \| Ari Hill (official)
  - expand-us.tsv:3 | סוכל'ה | -fs__I28MdA | studio | spec:expand-us.tsv | channel: 
- **keep shwekey-im-eshkachech-yerushalayim** (S_qCXuA78gQ)
  - shwekey-im-eshkachech-yerushalayim | אם אשכחך ירושלים | S_qCXuA78gQ | studio | catalog | channel: ארז הראל - צילום ועריכת וידאו
  - kids-choirs.tsv:132 | אם אשכחך ירושלים | rdiX7llxrZI | studio | spec:kids-choirs.tsv | channel: 
- **keep shwekey-eishes-chayil-shenker** (1EuNo_74uDc)
  - shwekey-eishes-chayil-shenker | אשת חיל (שנקר) | 1EuNo_74uDc | studio | catalog | channel: Yaakov Shwekey - Topic (official)
  - shwekey-eishes-chayil-waldner | אשת חיל (וולדנר) | a_0mkxf9zPI | studio | catalog | channel: Yaakov Shwekey - Topic (official)
- **keep abish-brodt-aderaba-feat-abish-brodt** (JnTuxWPHHck)
  - abish-brodt-aderaba-feat-abish-brodt | אדרבה (עם אביש ברודט) | JnTuxWPHHck | studio | catalog | channel: Yossi Green - Topic (official)
  - abish-brodt-aderaba-abish-brodt | אדרבה | 9EfXR9_Nc3c | studio | catalog | channel: Yossi Green Official
- **keep uri-davidi-ani-chai-uri-davidi** (v1STFA6PBs8)
  - uri-davidi-ani-chai-uri-davidi | אני חי | v1STFA6PBs8 | studio | catalog | channel: Uri Davidi אורי דוידי (official)
  - uri-davidi-ani-chai-acapella | אני חי (אקפלה) | cz0TomQRWMk | vocal | catalog | channel: Uri Davidi אורי דוידי (official)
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
- **keep lipa-schmeltzer-oy-chanukah-live** (nPT_R8pE9aM)
  - lipa-schmeltzer-oy-chanukah-live | אוי חנוכה (בהופעה) | nPT_R8pE9aM | live | catalog | channel: Lipa Schmeltzer - Topic (official)
  - lipa-schmeltzer-oy-chanukah | אוי חנוכה | lhLRpJUGL54 | studio | catalog | channel: SameachMusic
- **keep fried-shabbos-medley** (cS7ZMt-IC8o)
  - fried-shabbos-medley | מחרוזת שבת | cS7ZMt-IC8o | studio | catalog | channel: Avraham Fried - Topic (official)
  - fried-shabbat-medley | מחרוזת שבת | QSGwsOY4Sms | live | catalog | channel: Chabad Telethon
- **keep freilach-band-second-dance-medley-eli-marcus** (M6us8q4LIAY)
  - freilach-band-second-dance-medley-eli-marcus | מחרוזת ריקוד שני (עם אלי מרקוס ומשוררים) | M6us8q4LIAY | dance | catalog | channel: Freilach Band (official)
  - freilach-band-second-dance-medley-beri-weber | מחרוזת ריקוד שני (עם בערי וובר ומקהלת ידידים) | enIBSFWh7Vk | dance | catalog | channel: Freilach Band (official)
- **keep miami-boys-choir-the-simcha-song-live-1997** (8y0DQ3U1UlM)
  - miami-boys-choir-the-simcha-song-live-1997 | The Simcha Song (Live 1997) | 8y0DQ3U1UlM | live | catalog | channel: Yerachmiel Begun & The Miami Boys Choir (official)
  - miami-boys-choir-the-simcha-song | The Simcha Song | lyeZzDsxsAE | kids | catalog | channel: The Miami Boys Choir - Topic (official)
- **keep miami-boys-choir-od-yeshama** (5udRM88bqis)
  - miami-boys-choir-od-yeshama | עוד ישמע | 5udRM88bqis | kids | catalog | channel: The Miami Boys Choir - Topic (official)
  - kids-choirs.tsv:14 | עוד ישמע | CFfgLHat6ys | kids | spec:kids-choirs.tsv | channel: 
- **keep miami-boys-choir-light-up-the-nights** (MxacREIhVwY)
  - miami-boys-choir-light-up-the-nights | Light Up the Nights | MxacREIhVwY | kids | catalog | channel: The Miami Boys Choir - Topic (official)
  - miami-boys-choir-light-up-the-nights-live | Light Up the Nights (Live) | orGQspg1Mpw | live | catalog | channel: Yerachmiel Begun & The Miami Boys Choir (official)
- **keep miami-boys-choir-yavo** (HsCngH9rHbo)
  - miami-boys-choir-yavo | יבוא | HsCngH9rHbo | vocal | catalog | channel: The Miami Boys Choir - Topic (official)
  - miami-boys-choir-yovoh | יבוא | b-O7r2nTGxA | kids | catalog | channel: The Miami Boys Choir - Topic (official)
- **keep yeshiva-boys-choir-shabichi-ybc-iii** (ASGUt49arbE)
  - yeshiva-boys-choir-shabichi-ybc-iii | שבחי | ASGUt49arbE | kids | catalog | channel: The Yeshiva Boys Choir - Topic (official)
  - yeshiva-boys-choir-shabechi | שבחי | o3NdyguxwFo | kids | shard:songs1 | channel: ISRAELSHALOMISRAEL7
- **keep abie-rotenberg-yankel** (M5vf3qLCK2g)
  - abie-rotenberg-yankel | Yankel | M5vf3qLCK2g | studio | catalog | channel: Abie Rotenberg - Topic (official)
  - abie-rotenberg-yankel-two | Yankel (2) | XDki6ZnIdcs | studio | catalog | channel: Abie Rotenberg - Topic (official)
- **keep helfgot-kol-nidrei-helfgot** (8jJR2ComADo)
  - helfgot-kol-nidrei-helfgot | כל נדרי | 8jJR2ComADo | chazzanut | catalog | channel: בית הספר למוסיקה יהודית
  - helfgot-kol-nidrei-with-itzhak-perlman | כל נדרי (עם יצחק פרלמן) | vOzmq887oKE | chazzanut | catalog | channel: ItzhakPerlmanVEVO

### Same youtubeId listed in several shards/spec files (merge keeps the first)

- 3DBkn02-NTM: catalog:sruly-green-bekitcha, shard:expand-israeli:sruly-green-bekitcha, shard:expand-us:sruly-green-bekitcha, spec:expand-israeli.tsv:expand-israeli.tsv:57, spec:expand-us.tsv:expand-us.tsv:10
- 7TN7NJJy8l8: catalog:beri-weber-mechadesh, shard:hasidic-pop-us:beri-weber-mechadesh, shard:new-releases:beri-weber-mechadesh, spec:hasidic-pop-us.tsv:hasidic-pop-us.tsv:41, spec:new-releases.tsv:new-releases.tsv:21
- 98zbfdwHEl4: catalog:malchus-choir-latkes-nacht, shard:kids-choirs:malchus-choir-latkes-nacht, shard:new-releases:malchus-choir-latkes-nacht-chanukah-medley, spec:kids-choirs.tsv:kids-choirs.tsv:108, spec:new-releases.tsv:new-releases.tsv:40
- __9BM009dzY: catalog:dovy-meisels-haben-yakir, shard:israeli-haredi:dovy-meisels-haben-yakir, shard:new-releases:dovy-meisels-haben-yakir, spec:israeli-haredi.tsv:israeli-haredi.tsv:88, spec:new-releases.tsv:new-releases.tsv:30
- dX7y8fbahrU: catalog:shwekey-shabbos, shard:new-releases:shwekey-shabbos, shard:songs2:shwekey-shabbos, spec:new-releases.tsv:new-releases.tsv:25, spec:songs2.tsv:songs2.tsv:33
- uT2_I2RzQgs: catalog:yeshiva-boys-choir-ilon, shard:expand-us:yeshiva-boys-choir-ilon, spec:expand-us.tsv:expand-us.tsv:19, spec:kids-choirs.tsv:kids-choirs.tsv:67
- w5adXAmJUow: catalog:shwekey-all-week-shabbos, shard:new-releases:shwekey-all-week-shabbos, shard:songs2:shwekey-all-week-shabbos, spec:new-releases.tsv:new-releases.tsv:23, spec:songs2.tsv:songs2.tsv:35
- xLi2TFXqJU8: catalog:lipa-schmeltzer-i-need-my-afikoman, shard:expand-us:lipa-schmeltzer-i-need-my-afikoman, shard:songs3:lipa-schmeltzer-i-need-my-afikoman, spec:expand-us.tsv:expand-us.tsv:12, spec:songs3.tsv:songs3.tsv:21

## Albums - same title for the same artist under different ids

(none)

## Playlists - near duplicates

- israeli-haredi-emuna / sephardi-haredi-emuna: same id apart from the segment prefix -> keep israeli-haredi-emuna
- israeli-haredi-hits / kids-choirs-hits: same id apart from the segment prefix -> keep kids-choirs-hits
- sephardi-haredi-shabbat / vocal-acapella-shabbat: same id apart from the segment prefix -> keep vocal-acapella-shabbat
