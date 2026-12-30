# Project reference

## Purpose and technology

Vault is a single-user password manager built with Angular 22 as a static PWA.
There is no Vault backend: Nicolabz Identity (`https://auth.nicolabz.dev`)
provides Google sign-in and versioned Google Drive storage.
The production address is `https://vault.nicolabz.dev`.

## Architecture and conventions

- `src/app/core/`: encryption, session, storage and synchronization.
- `src/app/domain/`: typed vault model and rules, independent of Angular and the browser.
- `src/app/features/<name>/<name>-page.component.{ts,html}`: one lazy route per screen.
- `src/app/layout/`: application shell and header. `src/app/shared/`: small reusable pieces.
- `public/nicolabz/`: copied design-system assets. Never edit them; run the sync script.

Create a folder only when it has content. Interface text is in French;
documentation is in English.

## Security rules

- The vault uses its own JSON envelope: Argon2id derives a key that unlocks a random
  vault key, which encrypts the content with AES-256-GCM and a new IV at each save.
- The master password, keys and decrypted content stay in memory. Never store, log or
  send them. Only encrypted content may leave the device.
- A password is copied without being displayed. Only the entry sheet can reveal it.
- Hidden protected links must not reach the page: no title, address or search result.
- Never silently overwrite a synchronization conflict: merge entry by entry.
- Use fictitious data only until the security review is complete.
- The Content Security Policy in `scripts/preview.js` is the target for production.
  It refuses inline styles and scripts, so keep styles in `src/styles.scss` instead of
  component `styles`, and do not use inline `style` attributes.

## Interface

Follow the documentation of the
[Nicolabz design system](https://github.com/Diuxx/nicolabz-design-system).
Use its `nz-*` classes and components first. Do not invent public `nz-*` classes.
Record each verified gap in the root `new-element.md`, in English.

See [USAGE.md](USAGE.md) for commands.
