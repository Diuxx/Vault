# Vault

Vault is a personal password manager. It is an installable web app whose data is
encrypted on the device before it reaches Google Drive.

It is ready for a trial period: use it with a few low-risk accounts and keep another manager.

## Features

- Create, unlock and lock an encrypted vault kept on the device, and change its master password.
- Add, edit, delete, search and filter entries, with their previous passwords.
- Reopen the vault with a written recovery key if the master password is forgotten, and replace that key.
- Erase a vault that can no longer be opened and start again with an empty one.
- Copy a password without displaying it, then try to clear the clipboard.
- Optionally synchronize the encrypted vault with Google Drive and merge changes from several devices.
- Install it as an app and open the local vault offline, or keep no copy on a shared device.
- Import a CSV from a browser or password manager; export and restore an encrypted backup.
- Keep links in nested folders, protect some with the master password, and import browser bookmarks.
- Generate passwords, and lock automatically after a period of inactivity.
- Light and dark themes from the Nicolabz design system.

## Quick start

Requires Node.js 24.15 or later in the 24.x line.

```bash
npm ci
npm start
```

Open [http://localhost:4200](http://localhost:4200).

## Deployment

Vault is a static site served by Nginx. Three scripts, run from a clone on the server, manage it:

| Script | Role |
| --- | --- |
| `ops/deploy.sh` | Test, build and publish a release, and set up Nginx and HTTPS |
| `ops/check.sh` | Check the online site, without changing anything |
| `ops/clean.sh` | Remove Vault from the server, and nothing else |

```bash
# First deployment
bash ops/deploy.sh --ssl --email=you@example.org
bash ops/check.sh

# Update, after a git pull
bash ops/deploy.sh

# Return to the previous release
bash ops/deploy.sh --rollback

# See what cleaning would remove, then remove it
bash ops/clean.sh --dry-run
bash ops/clean.sh
```

Each deployment creates a new release, then switches to it at once: a failed build leaves the site unchanged. To move to
another domain, clean, then deploy again with `--domain=`.

Read the [deployment instructions](docs/USAGE.md#deployment) for prerequisites and
[domain changes](docs/USAGE.md#remove-or-change-the-domain) before you start.

## Documentation

See the [usage guide](docs/USAGE.md).
