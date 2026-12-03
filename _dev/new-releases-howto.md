# new-releases — שגרה שבועית לעדכון "חדשים"

מטרה: להוסיף לקטלוג שירים חדשים (2-3 החודשים האחרונים) מסינגלים רשמיים. קבצים: `_dev/specs/new-releases*.tsv`, בנייה: `python tools/build_shard.py new-releases`.

## 1. גילוי (קריאה בלבד, בטאב דפדפן משלך)
- https://kcm.fm/News — רשימת כותרות (get_page_text).
- https://newsmusic.blogspot.com/YYYY/MM/ — ארכיון חודשי; להריץ JS קריאה בלבד שמחלץ רק `h2.date-header` ו-`.post-title` (תאריך+כותרת). אין ללחוץ על קישורי הורדה/Drive.
- https://hamenagen.net/הורדת-סינגלים/ — רשימת מבזקים/סינגלים (קריאה בלבד, לא להוריד).
- shir-bot.ze-kal.top נחסם (403) — לדלג. אפשר להוסיף אתרי חדשות דומים דרך WebSearch.
- לוקחים רק עובדות: אמן, שם שיר, תאריך משוער. לא מעתיקים טקסט/תמונות. עד ~30 טעינות לאתר.

## 2. מציאת העלאה רשמית ביוטיוב (חובה, לא מהאתרים!)
- WebSearch עם `allowed_domains: ["youtube.com"]`, שאילתה בסגנון כותרת יוטיוב: `<אמן> <שם שיר>` בעברית, ואם נכשל — תעתיק לועזי (`Hershy Eisenbach Makdim Shalom`).
- רק מזהה שנראה בתוצאה (`watch?v=...`). לבדוק בתיאור התוצאה "לפני N ימים" כדי לוודא חדש (אחרי ~יולי 2026).
- שאילתות ארוכות עם כמה שמות לעיתים נכשלות/נחסמות ("Blocked by Nativ") — לנסות ניסוח קצר יותר. שירים מהימים האחרונים לרוב עדיין לא באינדקס; לנסות שוב כעבור כמה ימים.
- ערוץ Topic (Provided to YouTube) מתקבל כרשמי.

## 3. הוספת שורות
1. לבדוק שהאמן קיים: `grep -ri <שם> _dev/specs/*.artists.tsv data/shards/*.json`; אחרת להוסיף ל-`new-releases.artists.tsv`.
2. להוסיף שורה ל-`new-releases.tsv` (עמודות לפי RESEARCH_BRIEF §5), `year`=2026, חנוכה → occasion `chanukah`, חגים → `holidays`.
3. להריץ `python tools/build_shard.py new-releases`; לבדוק ב-`data/shards/new-releases.json` ש-`verified.ytTitle/ytChannel` תואמים לאמנים.
4. לעדכן פלייליסטים ב-`new-releases.playlists.tsv` (ytids חייבים להיות שורות בקובץ), לתעד מקור ב-`_dev/sources.md`.
5. `python tools/merge_shards.py` ואז `python tools/validate_catalog.py` (חייב errors 0), ו-`python tools/audit_attribution.py`.

## 4. כללים
חרדי בלבד, בלי שירת נשים, בלי רמיקס DJ/סטים ארוכים/AI. גבולי → `_dev/needs-review-new-releases.md`. לא מורידים כלום, לא נוגעים בכפתורי הורדה/פרסומות.

## 5. לקחים מההרצה השנייה (2026-12-02)
- **שאילתות שעובדות הכי טוב:** כותרת הפוסט בבלוג כמעט מילה במילה (`אמן - שם שיר`, בעברית, בלי ה-`&`). שירים בני 2-14 שבועות נמצאו בכ-40% מהמקרים; שירים מהשבוע האחרון כמעט אף פעם — להריץ שוב אחרי כמה ימים.
- ארכיון חודשי של הבלוג: `newsmusic.blogspot.com/2026/MM/` + JS שמחלץ `h2.date-header` ו-`.post-title` (אוגוסט כולל 95 פוסטים בכמה עמודים; הקישור "older" בתחתית). טאב דפדפן נסגר בין סשנים — ליצור חדש (`tabs_create`).
- לפני הוספת אמן/שיר: להריץ `python tools/check_dupes.py` — מקטעים אחרים יוצרים אמנים (bentzi-stein, baruch-vizel) ושירים זהים במקביל; להשתמש בקיימים.
- תקציב חיפוש משותף לכל הסוכנים: להעדיף שאילתות ממוקדות, ולא להריץ יותר מ~12 במקביל.
- דרישה: לא לכלול שירים/הקלטות מעל ~10 דקות (לדוגמה "התעוררות עלאה" של 35 דקות).
