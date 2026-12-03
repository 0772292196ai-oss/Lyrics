// Site configuration. Everything here is optional.
// Leave googleClientId / apiBase empty to run as a pure static site (GitHub Pages): login/admin/sync stay hidden.
export default {
  siteName: 'ניגון',
  googleClientId: '000000000000-csp-smoke-test.apps.googleusercontent.com',   // Google OAuth Web client id (see SETUP-CLOUDFLARE.md)
  apiBase: 'https://nigun-api.0583283388z.workers.dev',          // '' = disabled; else the Cloudflare Worker origin, e.g. https://nigun-api.NAME.workers.dev (no trailing slash)
  issuesUrl: '',        // e.g. https://github.com/USER/REPO/issues  (removal requests)
};
