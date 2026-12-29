# Architecture summary

- Angular 22 standalone, zoneless application. `src/app/app.routes.ts` opens on
  `/verrou` (full-screen workspace layout). `/coffre`, `/generateur`, `/sauvegarde` and
  `/reglages` are lazy children of `layout/shell.ts` (app shell layout).
- The screens are empty. The lock is only a page: no encryption, session guard, storage,
  Google sign-in or service worker exists yet.
- `index.html` loads the copied design-system files. `src/nicolabz.d.ts` types the two
  global scripts, and `shared/theme-toggle.ts` and `layout/header.ts` connect them.
- `scripts/preview.js` serves the production build with the target Content Security Policy.
  Vitest covers the routes; Playwright checks every screen on that server.
