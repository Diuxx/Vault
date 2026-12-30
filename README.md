# Vault

Vault is a personal password manager. It is an installable web app whose data is
encrypted on the device before it reaches Google Drive.

It is ready for a trial period: use it with a few low-risk accounts and keep another manager.

## Features

- Create, unlock and lock an encrypted vault kept on the device, and change its master password.
- Add, edit, delete, search and filter entries, with their previous passwords.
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

`ops/deploy.sh` builds and publishes the static site on a server with Nginx. See the
[deployment instructions](docs/USAGE.md#deployment).

## Documentation

See the [usage guide](docs/USAGE.md).
