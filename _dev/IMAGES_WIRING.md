# IMAGES_WIRING - מה להעלות ל-GitHub

## קוד (לדרוס)
- index.html (רק שורות head: אייקונים, manifest, og/twitter, images.css; יש לשמור על ה-CSP כפי שהוא אצל סוכן הנגן)
- js/catalog.js, js/store.js, js/main.js
- js/ui/common.js, js/ui/pages1.js, js/ui/pages2.js, js/ui/pages3.js
- css/layout.css (תיקון שדה החיפוש), css/images.css (חדש)
- manifest.webmanifest (חדש, בשורש)
- README.md

## תמונות (assets/img/) - רק אלה בשימוש
hero-home.jpg, og-image.jpg, icon-192.png, icon-512.png, icon-180.png, placeholder-artist.jpg, placeholder-album.jpg,
cat-boidem, cat-breslov, cat-chabad, cat-chanukah, cat-chassidic, cat-chazzanut, cat-contemporary, cat-holidays, cat-kids,
cat-kumzitz, cat-litvish, cat-modzitz, cat-nigunim, cat-sephardi, cat-shabbat, cat-vocal, cat-wedding, cat-yerushalayim (.jpg)
לא להעלות: emblem.png (מקור בלבד). manifest.json / README.md בתיקיית img אופציונליים.

## לא בבעלותי (נשארו ככה)
js/ui/bar.js (שורת האמן בנגן עדיין מחוברת ב-"،") ו-js/ui/admin/catalog.js (אותו דבר): להחליף `'، '` ב-`', '` בהזדמנות.
