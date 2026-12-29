# Usage

## Setup

Use Node.js 24.15 or later in the 24.x line, then run `npm ci`.

## Commands

| Command | Purpose |
| --- | --- |
| `npm start` | Development server on [http://localhost:4200](http://localhost:4200) |
| `npm test` | Unit tests |
| `npm run build` | Production build in `dist/browser/` |
| `npm run preview` | Serve that build on [http://localhost:4180](http://localhost:4180) with the target Content Security Policy |
| `npm run e2e` | Browser tests on the production build; run `npm run build` first |
| `npm run check` | Formatting, unit tests and build |

The browser tests need Chromium: run `npx playwright install chromium` once, or set
`CHROMIUM_PATH` to an installed Chrome or Chromium.

## Local vault

The first screen creates a vault with a master password of at least 12 characters. The encrypted
file stays in this browser's IndexedDB, separately for each address and port. Use fictitious data only.

There is no way to recover a forgotten master password. To start again with an empty vault, clear
the site data in the browser settings; this permanently deletes the local vault.

The browser must provide a secure context: use HTTPS or `localhost`. A plain HTTP address on the
local network does not work.

## Entries and clipboard

Use **Copier** in the list to copy a password without displaying it. Only the entry sheet can show it,
for 10 seconds. The clipboard is cleared after 30 seconds, or when you return to Vault if another
window was active at that time. This replaces whatever the clipboard then contains. It is not
guaranteed: Firefox and Safari can require a click, and a system clipboard history can keep a copy.

The vault locks after 5 minutes without activity; an unsaved form is then lost. Both delays can be
changed in the settings.

## Google Drive

Vault stores one encrypted file per Google account through Nicolabz Identity. An administrator first
declares it at `https://auth.nicolabz.dev/admin/applications`:

| Setting | Value |
| --- | --- |
| ID | `vault` |
| Origins | `https://vault.nicolabz.dev` |
| `requiresDrive` | Enabled |
| `multiple` | Disabled |

For local development, run Nicolabz Identity on `http://localhost:3000` and declare
`http://localhost:4200` and `http://localhost:4180` there. Production refuses `localhost` origins.

Connect from the first screen, or later from **Sauvegarde**. Signing in leaves the page, so the vault
locks. Changes made offline are sent when the network returns while the vault is unlocked, or at the
next unlock. Signing out of Google also signs out of the other Nicolabz applications; the local vault
stays on the device.

The encrypted file must stay below 1 MiB, about 1,500 entries.

## Update the design system

With `nicolabz-design-system` cloned next to this repository:

```bash
npm run sync:design-system
```

Pass another path after `--` if needed. The script refuses uncommitted changes in the
design system's `src/` and writes the source commit at the top of each CSS and JavaScript file.
