# PROGRESS-backend
עודכן: 2026-12-02T19:22:17 | 100%
- [x] db/schema.sql (idempotent; נבדק פעמיים ב-sqlite)
- [x] worker/worker.js (60 משפטי SQL עוברים קומפילציה; הקוד האמיתי רץ בדפדפן מול SQLite דרך shim)
- [x] tools/mock_api.py (127.0.0.1:8090, --sql-shim, --serve-site)
- [x] js/auth.js, js/api.js, css/backend.css, js/ui/admin/{ui,admin,catalog}.js
- [x] tools/apply_overlay.py (נבדק על עותק)
- [x] tools/test_backend.html+js: 95/95 עוברים
- [x] SETUP-CLOUDFLARE.md
- [x] QA בדפדפן: התחברות dev, סנכרון, הצעה/אישור, דיווח, הסתר/מחק/שחזר, מובייל
לא נבדק: Cloudflare Workers/D1 אמיתיים, Google GIS אמיתי (כפתור/CSP), אימות JWKS חי.
חסימות: אין
