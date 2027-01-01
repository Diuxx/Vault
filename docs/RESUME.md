# Architecture summary

- Angular 22 standalone, zoneless application. `src/app/app.routes.ts` opens on
  `/verrou` (app shell without navigation). `/coffre`, `/warez`, `/generateur`, `/sauvegarde` and
  `/reglages` are lazy children of `layout/shell.ts` (app shell layout).
- `core/vault-session.ts` holds the opened vault in a signal, in memory only. Route guards in
  `core/session.guards.ts` require it for every screen except the lock. A reload locks.
- `domain/vault-envelope.ts` defines and validates the encrypted file. `core/vault-crypto.ts`
  encrypts it; `core/argon2.ts` derives the key with `hash-wasm`, in a worker that ends after use.
  New vaults use 64 MiB and 3 passes. The parameters are stored in the file, within checked bounds.
- `core/vault-storage.ts` keeps one file in IndexedDB. Each write names the version it replaces and
  fails if another tab wrote first. Changing the master password also replaces the vault key.
- `VaultSession.update` applies a pure change from `domain/vault-content.ts` to the latest stored
  file, so tabs do not lose each other's entries. Writes are queued. Entries are dated, replaced
  passwords go to the entry history, and deletions leave a dated mark for the future merge.
- `domain/links.ts` stores links and folders next to the entries, with the same dates and deletion marks.
  `LinkTree` derives the hierarchy. An item whose folder was deleted on another device, or a folder caught
  in a loop after a merge, returns to the root and counts as protected.
- `features/links/link-guard.ts` belongs to the page, so leaving it hides everything. It checks the master
  password against the open file and reveals all protected items for one minute without activity.
- The envelope is version 3 once the vault has a recovery key, so that older clients refuse the file instead
  of dropping what they do not know. Older files are version 2 with links or folders, and 1 otherwise.
- The recovery key wraps the same vault key as the master password. `content.recovery` holds the key and the
  wrapped block, and is authoritative; `envelope.recovery` is a copy readable while locked. The first key is
  computed from the vault key, so that devices offline at the same time create the same one, then it
  is kept when the vault key changes. `VaultSession.recover` replaces the forgotten password.
  If Drive changed meanwhile, `reconcile` opens its file with the recovery key instead of that password.
  `replaceRecoveryKey` also replaces the vault key, which an older copy may have exposed.
- `VaultSync.startOver` replaces a vault nobody can open. It takes the current Drive file as `base`, so the
  next synchronization overwrites it, and stops as usual if another device writes in between.
- `domain/bookmark-import.ts` reads the Netscape bookmark format without a DOM.
- `core/secret-clipboard.ts` copies from memory and clears the clipboard after a delay. Browsers
  refuse this while another window is active, so it then waits for Vault to regain focus.
- `core/vault-lock.ts` locks after inactivity. It compares clock times because timers stop in sleep.
- `core/settings.ts` keeps non-secret device settings in `localStorage`, in plain text.
- `core/notifications.ts` moves the toast region into the open modal dialog, which would hide it.
- `core/identity-api.ts` calls Nicolabz Identity: `http://localhost:3000` on `localhost`,
  `https://auth.nicolabz.dev` elsewhere. Nothing is called before the user asks to connect.
- `core/vault-sync.ts` exchanges the encrypted file after unlocking, after each change, and when the
  network or the page comes back. IndexedDB keeps the linked user id and the last file common to the
  device and Drive (`base`, identified by its IVs). A device never sends to another account.
- `core/reconcile.ts` chooses what to keep and send; `domain/merge.ts` merges entry by entry. The
  latest change wins and the other password goes to the history. A damaged key block or content in
  Drive under a known version is repaired from the device. If both sides changed and the vault
  keys differ, the user enters the password of the Drive vault, whose master password then wins
  unless only this device changed it since `base`.
- The local-copy choice lives next to the file in IndexedDB and changes with it in one transaction.
  Without a copy, `VaultStorage` holds the encrypted file in the tab's memory until the lock, and the
  lock screen downloads it again. `VaultSync.unsaved` drives the warning before a lock loses changes;
  Google then opens in another tab. The copy is erased only after Drive confirms the same file.
- `src/pwa/sw.js` serves the public build files from one versioned cache; everything else, including
  Nicolabz Identity, goes to the network. `scripts/build-offline.js` lists and hashes the files after
  each build. `core/app-update.ts` offers a new version and reloads only when the user asks.
- An export is the encrypted envelope itself (`core/vault-export.ts`). On a blank device it becomes the
  vault; in an open vault, `restoreBackup` adds back missing entries and keeps the latest versions.
- `domain/csv-import.ts` parses exports by column name, skips duplicates and rows without a password,
  and the dialog shows a preview without passwords.
- `index.html` loads the copied design-system files. `src/nicolabz.d.ts` types the two
  global scripts, and `shared/theme-toggle.ts` and `layout/header.ts` connect them.
- `ops/deploy.sh` publishes each build as a separate release behind a `current` link; `ops/check.sh`
  verifies a deployed site, and `ops/clean.sh` removes only what the deployment installed. `ops/nginx/headers.conf` holds the only copy of the security headers.
- `scripts/preview.js` serves the production build with that Content Security Policy, plus local Identity.
  Vitest covers the routes, encryption, session and domain rules; Playwright checks every
  screen and the vault life cycle on that server, and that copying never puts a password in the page.
  `e2e/identity.ts` imitates Nicolabz Identity to test several devices. Service workers are blocked in
  browser tests except `pwa.spec.ts` and `shell.spec.ts`, because Playwright cannot intercept their requests.
