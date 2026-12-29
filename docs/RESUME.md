# Architecture summary

- Angular 22 standalone, zoneless application. `src/app/app.routes.ts` opens on
  `/verrou` (full-screen workspace layout). `/coffre`, `/generateur`, `/sauvegarde` and
  `/reglages` are lazy children of `layout/shell.ts` (app shell layout).
- `core/vault-session.ts` holds the opened vault in a signal, in memory only. Route guards in
  `core/session.guards.ts` require it for every screen except the lock. A reload locks.
- `domain/vault-envelope.ts` defines and validates the encrypted file. `core/vault-crypto.ts`
  encrypts it; `core/argon2.ts` derives the key with `hash-wasm`, in a worker that ends after use.
  New vaults use 64 MiB and 3 passes. The parameters are stored in the file, within checked bounds.
- `core/vault-storage.ts` keeps one file in IndexedDB. Each write names the version it replaces and
  fails if another tab wrote first. Changing the master password also replaces the vault key.
- The vault, generator and backup screens are empty. Entries, automatic locking, Google sign-in,
  synchronization and the service worker do not exist yet.
- `index.html` loads the copied design-system files. `src/nicolabz.d.ts` types the two
  global scripts, and `shared/theme-toggle.ts` and `layout/header.ts` connect them.
- `scripts/preview.js` serves the production build with the target Content Security Policy.
  Vitest covers the routes, encryption and session; Playwright checks every screen and the vault
  life cycle on that server.
