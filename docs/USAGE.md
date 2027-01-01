# Usage

## Setup

Use Node.js 24.15 or later in the 24.x line, then run `npm ci`.

## Commands

| Command | Purpose |
| --- | --- |
| `npm start` | Development server on [http://localhost:4200](http://localhost:4200) |
| `npm test` | Unit tests |
| `npm run build` | Production build in `dist/browser/`, with its service worker |
| `npm run preview` | Serve that build on [http://localhost:4180](http://localhost:4180) with the target Content Security Policy |
| `npm run e2e` | Browser tests on the production build; run `npm run build` first |
| `npm run check` | Formatting, unit tests and build |

The browser tests need Chromium: run `npx playwright install chromium` once, or set
`CHROMIUM_PATH` to an installed Chrome or Chromium.

## Local vault

The first screen creates a vault with a master password of at least 12 characters. The encrypted
file stays in this browser's IndexedDB, separately for each address and port.

Without the master password or the [recovery key](#recovery-key), nobody can open the vault. To start again
with an empty vault, choose **Mot de passe oublié ?**, then **Effacer ce coffre et recommencer** on the lock
screen. This permanently replaces the vault on the device and, if it is linked, in Google Drive. A linked
vault needs the network and its Google account; otherwise nothing is erased.

Clearing the site data in the browser only deletes the local copy: a linked vault comes back from Drive.
Another device that still opens the old vault keeps its copy and asks for the new master password before
merging its entries into the new vault.

The browser must provide a secure context: use HTTPS or `localhost`. A plain HTTP address on the
local network does not work.

## Recovery key

Every vault has a recovery key of 28 characters, shown as a permanent **Clé de secours** entry above the
others. It cannot be edited or deleted. Vault asks for the master password before showing it, and reminds
you to write it down until **Je l'ai notée** is checked. Keep it on paper: inside the vault only, it is
useless once the master password is forgotten.

On the lock screen, or when restoring an export on a blank browser, **Mot de passe oublié ?** opens the
vault with this key and sets a new master password. Dashes, spaces and lowercase letters are accepted.

- The key stays the same when the master password changes. Whoever has both the key and the encrypted file
  can open the vault.
- If someone may have seen the key, show it, then choose **Remplacer la clé**. The old key no longer opens the
  vault. A linked vault must be fully synchronized first; otherwise nothing changes. Other devices then ask
  once for the master password in **Sauvegarde**, and their local copy still opens with the old key until then.
- A replacement cannot protect earlier copies: exports already made, and the old versions that Google Drive
  usually keeps for 30 days, still open with the old key. Delete old exports. If someone may have had the key
  and such a file, also change the passwords it contains.
- A vault created before this feature gets its key the next time it is opened with the master password.
  An older export has none and still needs its master password.
- When two separate vaults are merged, the key of the Drive vault remains, like its master password. A
  notice says so.
- An older Vault version refuses a file that has a recovery key and asks for a reload.

## Entries and clipboard

Use **Copier** in the list to copy a password without displaying it. Only the entry sheet can show it,
for 10 seconds. The clipboard is cleared after 30 seconds, or when you return to Vault if another
window was active at that time. This replaces whatever the clipboard then contains. It is not
guaranteed: Firefox and Safari can require a click, and a system clipboard history can keep a copy.

The vault locks after 5 minutes without activity; an unsaved form is then lost. Both delays can be
changed in the settings.

## Links (Warez menu)

Links are saved in the same encrypted file as the entries. Folders can be nested. Only `http` and `https`
addresses are accepted.

A link or a folder can be protected. A protected link shows only **Lien protégé**; a protected folder
shows its name, not its content. The master password reveals every protected item at once. They are hidden
again after one minute without activity, or when leaving the menu; an unsaved form is then closed. While
hidden, they are left out of the search.

This protection covers a device left with the vault open. It adds no encryption: whoever knows the master
password can see everything.

**Importer** reads the HTML bookmark file exported by a desktop browser, up to 20 MiB. The preview lets you
choose folders. Addresses already saved and bookmarks that are not web pages are skipped. The file is in plain text: delete it afterwards.

Once a vault contains a link or a folder, a Vault version older than this menu refuses to open it and asks
for a reload, instead of silently dropping the links. This also applies to exports.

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

The encrypted file must stay below 1 MiB, about 1,500 entries. An import of bookmarks that would exceed it
is refused.

## Local copy

**Garder une copie sur cet appareil** is chosen when connecting to Google, and can be changed in the
settings. With a copy, the vault opens offline. Without one:

- the encrypted file is held in memory and disappears at each lock; every opening needs the network;
- a change not yet in Drive is lost by an automatic lock or by closing Vault. A manual lock warns first;
- the device keeps only the linked account number, the last synchronization date and file identifiers.

A vault that is not linked to Google always keeps its copy. Turning the option off first checks that
Drive has the latest version, and keeps the copy otherwise.

## Files

From **Sauvegarde**:

- **Exporter** downloads `coffre-<date>.vault.json`, the encrypted vault. It opens with the master
  password used at that time, even if it changes later.
- **Restaurer un export** adds missing entries and links back, including deleted ones. Those still in the vault
  keep their latest version. The first screen of a blank browser can also start from an export.
- **Importer un CSV** accepts exports with a header row from Chrome, Firefox, Safari, Bitwarden,
  KeePassXC and similar tools, up to 5 MiB. Every entry goes to the **Perso** category. Rows without a
  password, such as secure notes, and one-time codes are not imported; the preview counts them.

A CSV holds passwords in plain text: delete it after the import, including from the trash.

## Install and update

Use the browser menu, or **Installer l'application** in the settings when the browser offers it. After
the first visit the application opens offline. The development server has no service worker: use
`npm run build` and `npm run preview` to try it.

When a new version is ready, Vault shows a banner and waits for **Recharger**, which locks the vault.

Pages are served with the headers they had when cached: a change to the Content Security Policy alone
reaches installed devices only with the next version whose files differ.

## Deployment

The server needs Nginx, Certbot with its Nginx plugin, `sudo` and Node.js 24.15 or later in the 24.x line.
Vault itself is static files: nothing runs after the deployment.

Before the first deployment:

1. Point the DNS record of `vault.nicolabz.dev` to the server, with ports 80 and 443 open.
2. Declare Vault in Nicolabz Identity (see [Google Drive](#google-drive)).

Then, from a clone of the repository on the server:

```bash
bash ops/deploy.sh --ssl --email=you@example.org
bash ops/check.sh
```

| Command | Purpose |
| --- | --- |
| `bash ops/deploy.sh` | Test, build and publish a new release; no `sudo` after the first run |
| `bash ops/deploy.sh --nginx` | Also reinstall the security headers after a change in `ops/nginx/` |
| `bash ops/deploy.sh --rollback` | Return to the previous release |
| `bash ops/check.sh` | Check pages, headers, HTTPS and the Identity declaration, without changing anything |
| `bash ops/clean.sh` | Remove Vault from the server after a confirmation; `--dry-run` only shows the plan |

Pass `--domain=` to `deploy.sh`, or an address to `check.sh`, for another domain. Releases are in
`/var/www/vault/releases`; the last five are kept. A failed build or test leaves the site unchanged, and an
Nginx configuration that fails its test is restored. Once Certbot has added HTTPS, the script keeps
`/etc/nginx/sites-available/vault` and replaces only `/etc/nginx/snippets/vault-headers.conf`.

A rollback changes only the application. Vaults stay on the devices and in Google Drive.

### Remove or change the domain

`ops/clean.sh` removes the Nginx site, its headers file, `/var/www/vault` and the certificate named in the site
configuration. It keeps a certificate that covers other names or that another site uses. It refuses to touch a
configuration that does not serve `/var/www/vault`, and restores the site if Nginx rejects the result. Other sites,
Nicolabz Identity, the clone and the vaults are left alone.

Running `deploy.sh` with another `--domain=` is not enough once HTTPS is set up, because it keeps the existing Nginx site.
To change the domain:

1. On every device, synchronize or export the vault: the new address starts with empty storage.
2. Point the DNS record of the new domain to the server, and add its origin to `vault` in Nicolabz Identity.
3. On the server:

   ```bash
   bash ops/clean.sh
   bash ops/deploy.sh --ssl --domain=new.example.org --email=you@example.org
   bash ops/check.sh https://new.example.org
   ```

4. On every device, open the new address and get the vault back from Google Drive or from the export.

The site is offline between the two commands. Later updates need no `--domain=`. Let's Encrypt limits how many
certificates one domain can get per week, so avoid repeating this for the same domain.

## Update the design system

With `nicolabz-design-system` cloned next to this repository:

```bash
npm run sync:design-system
```

Pass another path after `--` if needed. The script refuses uncommitted changes in the
design system's `src/` and writes the source commit at the top of each CSS and JavaScript file.
