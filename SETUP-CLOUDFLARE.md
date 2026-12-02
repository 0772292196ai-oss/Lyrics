# הפעלת השרת (Cloudflare Worker + D1) והתחברות עם גוגל

האתר עצמו נשאר סטטי ב-GitHub Pages. השרת הוא Worker נפרד ב-Cloudflare (כתובת `*.workers.dev`) עם מסד נתונים D1.
**כל עוד `apiBase` ו-`googleClientId` ב-`js/config.js` ריקים, האתר עובד בדיוק כמו קודם** (בלי התחברות, סנכרון וניהול).

מה מקבלים: התחברות עם גוגל, מועדפים/פלייליסטים/היסטוריה מסונכרנים בין מכשירים, הצעת שיר, דיווח על סרטון שבור, ופאנל ניהול ב-`#/admin` (אישור הצעות, הוספה/עריכה/הסתרה/מחיקה של שירים וזמרים, דיווחים, יומן פעולות, ייצוא).

> המסכים בדשבורדים של Cloudflare ושל גוגל משתנים מדי פעם; השמות למטה הם של הממשק בעת הכתיבה. אם משהו נראה אחרת, חפשו את השם המקביל.
> החינמי של Cloudflare מספיק לאתר קטן (Workers: 100,000 בקשות ביום; D1: מיליוני קריאות וכ-100,000 כתיבות ביום).

---

## 1. יצירת מסד הנתונים (D1)
1. היכנסו ל-<https://dash.cloudflare.com> (חשבון חינמי מספיק).
2. בתפריט הצד: **Storage & Databases** ← **D1 SQL Database** ← **Create Database**.
3. שם: `nigun-db` ← **Create**.
4. בדף המסד פתחו את הלשונית **Console**.
5. פתחו את הקובץ `db/schema.sql` מהפרויקט, העתיקו את **כל** התוכן, הדביקו בתיבת ה-Console ולחצו **Execute**.
   אם מתקבלת שגיאה, הריצו כל פקודת `CREATE` בנפרד (הקובץ בטוח להרצה חוזרת).
6. בלשונית **Tables** אמורות להופיע 10 טבלאות: `users`, `favorites`, `playlists`, `playlist_items`, `history`, `suggestions`, `reports`, `catalog_overrides`, `audit_log`, `rate_limits`.

## 2. הגדרת התחברות בגוגל (OAuth)
1. היכנסו ל-<https://console.cloud.google.com> וצרו פרויקט חדש (למשל `nigun`).
2. **APIs & Services** ← **OAuth consent screen** (או **Google Auth Platform**):
   - סוג משתמשים: **External**. שם אפליקציה: `ניגון`. כתובת תמיכה ודוא"ל מפתח: שלכם. שמרו.
   - ב-Scopes אין צורך להוסיף כלום (נשתמש רק ב-email/profile/openid).
   - **Publishing status**: במצב *Testing* רק משתמשי בדיקה שהוספתם (Test users) יוכלו להתחבר. כדי שכל אחד יוכל, לחצו **Publish app** (בלי scopes רגישים אין צורך באימות של גוגל).
3. **APIs & Services** ← **Credentials** ← **Create credentials** ← **OAuth client ID**:
   - Application type: **Web application**, שם: `nigun-web`.
   - **Authorized JavaScript origins** (ללא `/` בסוף וללא נתיב), הוסיפו שניים:
     - `https://0772292196ai-oss.github.io`
     - `http://localhost:8080`
   - **Authorized redirect URIs**: להשאיר ריק (כפתור גוגל עובד בלי redirect).
   - **Create** והעתיקו את ה-**Client ID** (נראה כך: `1234-abcd.apps.googleusercontent.com`). זה **לא סוד**; את ה-Client secret אין צורך בכלל.
4. השינוי יכול לקחת כמה דקות עד שהוא נכנס לתוקף.

## 3. יצירת ה-Worker
1. **Workers & Pages** ← **Create** ← **Create Worker** (או **Start with Hello World**).
2. שם: `nigun-api` ← **Deploy**.
3. לחצו **Edit code**. מחקו את כל הקוד שבעורך, העתיקו את **כל** התוכן של `worker/worker.js` והדביקו. לחצו **Deploy**.
4. חזרו לדף ה-Worker ← **Settings** ← **Bindings** ← **Add** ← **D1 database**:
   - Variable name: **`DB`** (בדיוק, אותיות גדולות)
   - D1 database: `nigun-db` ← **Save / Deploy**.
5. **Settings** ← **Variables and Secrets** ← **Add**:

| שם | סוג | ערך |
|---|---|---|
| `GOOGLE_CLIENT_ID` | Text | ה-Client ID מסעיף 2 |
| `ADMIN_EMAILS` | Text | כתובת ה-Gmail שלכם (כמה מנהלים: מופרדים בפסיק) |
| `ALLOWED_ORIGINS` | Text | `https://0772292196ai-oss.github.io,http://localhost:8080` |
| `SESSION_SECRET` | **Secret** | מחרוזת אקראית ארוכה (ראו למטה) |

   ליצירת `SESSION_SECRET` (הריצו אצלכם בטרמינל והעתיקו את התוצאה, אל תשמרו אותה בקבצי הפרויקט):
   `python -c "import secrets;print(secrets.token_urlsafe(48))"`
   לחצו **Deploy** אחרי ההוספה.
6. העתיקו את כתובת ה-Worker (למשל `https://nigun-api.YOURNAME.workers.dev`) מראש דף ה-Worker.
7. בדיקה: פתחו בדפדפן `https://nigun-api.YOURNAME.workers.dev/api/health`. אמור להופיע JSON עם `"ok":true` ו-`"configured"` שבו כל הערכים `true`.
   ערך `false` מראה מה חסר (`db` = ה-binding, `google` = GOOGLE_CLIENT_ID, `secret` = SESSION_SECRET באורך 32+, `origins`, `admins`).

## 4. חיבור האתר לשרת
1. ב-`js/config.js` מלאו:
   ```js
   googleClientId: '1234-abcd.apps.googleusercontent.com',
   apiBase: 'https://nigun-api.YOURNAME.workers.dev',   // בלי / בסוף
   ```
2. ב-`index.html` החליפו את תג ה-`<meta http-equiv="Content-Security-Policy" …>` בזה (החליפו את כתובת ה-Worker):
   ```html
   <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' https://www.youtube.com https://s.ytimg.com https://accounts.google.com/gsi/client; frame-src https://www.youtube-nocookie.com https://www.youtube.com https://accounts.google.com/gsi/; img-src 'self' https://i.ytimg.com https://*.googleusercontent.com data:; style-src 'self' https://fonts.googleapis.com https://accounts.google.com/gsi/style; font-src https://fonts.gstatic.com; connect-src 'self' https://www.youtube.com https://nigun-api.YOURNAME.workers.dev https://accounts.google.com/gsi/; object-src 'none'; base-uri 'self'; form-action 'self'">
   ```
3. העלו ל-GitHub, המתינו לפרסום ב-Pages ופתחו את האתר: אמור להופיע כפתור **התחברות** בראש העמוד.
4. התחברו עם החשבון שהגדרתם ב-`ADMIN_EMAILS`: יופיעו הקישורים **הצעת שיר** ו-**ניהול**. פתחו `#/admin`.

## 5. בדיקות מהירות
- התחברות ← סימון מועדף ← פתיחת האתר במכשיר אחר עם אותו חשבון: המועדף מופיע.
- `#/suggest`: הדביקו קישור יוטיוב ← ב-`#/admin/suggestions` אשרו ← השיר מופיע באתר.
- תפריט "עוד" ליד שיר ← "דיווח על בעיה בסרטון…" ← מופיע ב-`#/admin/reports`.

## 6. תחזוקה
- **שינויי קטלוג**: נשמרים בשרת כ"שכבה" מעל `data/catalog.json` ומוצגים לכולם מיד. כדי לשלב אותם לקובץ הקבוע: בפאנל **ייצוא וייבוא** ← ייצוא, ואז
  `python tools/apply_overlay.py nigun-overlay-YYYY-MM-DD.json` (מאמת את הקטלוג, שומר גיבוי ב-`_dev/`), והעלו את `data/catalog.json`.
- **ניתוק כל המכשירים של משתמש**: "התנתקות מכל המכשירים" בתפריט החשבון. **ניתוק כולם**: שנו את `SESSION_SECRET`.
- **חסימת משתמש**: ב-Console של D1: `UPDATE users SET banned=1 WHERE email='x@gmail.com';`
- **מחיקת נתוני משתמש**: בתפריט החשבון ("מחיקת החשבון והנתונים שלי") או `DELETE FROM users WHERE email='…';`
- **עדכון קוד ה-Worker**: הדביקו שוב את `worker/worker.js` ולחצו Deploy. עדכוני סכמה: הריצו את `db/schema.sql` שוב (בטוח).
- אין להעלות ל-GitHub קובץ `.dev.vars` או כל סוד. (`SESSION_SECRET` נשמר רק ב-Cloudflare.)

## פתרון בעיות
| תסמין | סיבה אפשרית |
|---|---|
| אין כפתור התחברות באתר | `apiBase`/`googleClientId` ריקים, או `/api/health` לא נגיש (כתובת שגויה / CSP) |
| בקונסול: `blocked by CSP` | ה-CSP ב-`index.html` לא כולל את כתובת ה-Worker או את דומיינים של גוגל |
| `origin_not_allowed` | `ALLOWED_ORIGINS` לא כולל את מקור האתר המדויק (פרוטוקול+דומיין, ללא `/` בסוף) |
| בחלון גוגל: `origin_mismatch` | המקור לא נוסף ב-Authorized JavaScript origins, או שעדיין לא עבר זמן |
| "ההתחברות עם גוגל נכשלה" | `GOOGLE_CLIENT_ID` ב-Worker שונה מזה שב-`config.js` |
| `not_configured` | חסר binding בשם `DB` או `SESSION_SECRET` קצר מ-32 תווים |
| המשתמש לא רואה "ניהול" | האימייל לא ב-`ADMIN_EMAILS` (בדיקה בלי רגישות לאותיות) |

## בדיקה מקומית בלי Cloudflare וגוגל
```
python tools/mock_api.py --db :memory: --sql-shim --serve-site --port 8090
```
ואז לפתוח `http://127.0.0.1:8090/site/` (האתר) – השרת המדומה ב-`http://localhost:8090`, כך שהבדיקה היא cross-origin אמיתית. בחלון ההתחברות יופיע טופס "מצב פיתוח" (קיים **רק** בשרת המדומה, לא ב-`worker.js`).
בדיקות אוטומטיות: `http://127.0.0.1:8090/site/tools/test_backend.html`.
