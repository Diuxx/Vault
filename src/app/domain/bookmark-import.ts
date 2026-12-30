import { saveFolder, saveLink } from './links';
import { VaultContent } from './vault-content';
import { hostOf, readWebAddress } from './web-address';

export interface Bookmark {
  readonly title: string;
  readonly url: string;
}

/** Dossier lu dans le fichier. `parent` est sa place dans la liste, toujours avant lui. */
export interface BookmarkFolder {
  readonly name: string;
  readonly parent: number | null;
  readonly depth: number;
  readonly bookmarks: readonly Bookmark[];
}

export interface BookmarkImport {
  /** Favoris hors de tout dossier. */
  readonly loose: readonly Bookmark[];
  /** Dossiers qui contiennent au moins un favori à importer, à n'importe quel niveau. */
  readonly folders: readonly BookmarkFolder[];
  /** Déjà dans Warez ou répétés dans le fichier. */
  readonly duplicates: number;
  /** Favoris qui ne mènent pas à une adresse web, comme les scripts. */
  readonly unsupported: number;
}

export class BookmarkError extends Error {}

/** Place d'un coffre chiffré dans Drive : 1 Mio, dont un tiers pris par le base64. */
const maximumContent = 760 * 1024;

// Une valeur entre guillemets peut contenir « > ».
const tokens =
  /<h3\b(?:[^>"]|"[^"]*")*>([^<]*)<\/h3>|<a\b((?:[^>"]|"[^"]*")*)>([^<]*)<\/a>|<(\/?)dl\b[^>]*>/gi;

/** Lit l'export HTML d'un navigateur (format Netscape) sans rien enregistrer. */
export function readBookmarks(text: string, content: VaultContent): BookmarkImport {
  const known = new Set(content.links.map((link) => link.url));
  const loose: Bookmark[] = [];
  const folders: { name: string; parent: number | null; depth: number; bookmarks: Bookmark[] }[] = [];
  // Dossiers ouverts à cet endroit du fichier. Le premier niveau n'a pas de nom.
  const opened: (number | null)[] = [];
  let announced: number | null = null;
  let [read, duplicates, unsupported] = [0, 0, 0];

  for (const [, folderName, attributes, title, closing] of text.matchAll(tokens)) {
    const current = opened.at(-1) ?? null;
    if (folderName !== undefined) {
      const depth = current === null ? 0 : folders[current].depth + 1;
      const name = decode(folderName) || 'Sans nom';
      announced = folders.push({ name, parent: current, depth, bookmarks: [] }) - 1;
    } else if (attributes !== undefined) {
      read++;
      const href = decode(/\bhref="([^"]*)"/i.exec(attributes)?.[1] ?? '');
      const url = /^https?:\/\//i.test(href) ? readWebAddress(href) : '';
      if (!url) unsupported++;
      else if (known.has(url)) duplicates++;
      else {
        known.add(url);
        const list = current === null ? loose : folders[current].bookmarks;
        list.push({ title: decode(title) || hostOf(url), url });
      }
    } else if (closing) {
      opened.pop();
    } else {
      opened.push(announced ?? current);
      announced = null;
    }
  }
  if (!read) {
    throw new BookmarkError('Aucun favori trouvé. Choisis le fichier HTML exporté par ton navigateur.');
  }
  return { loose, folders: withoutEmpty(folders), duplicates, unsupported };
}

/** Ce que l'on garde de l'aperçu. */
export interface BookmarkChoice {
  /** Places des dossiers choisis dans `folders`. Un dossier sans son parent est ignoré. */
  readonly folders: ReadonlySet<number>;
  readonly loose: boolean;
  readonly destination: string | null;
  readonly locked: boolean;
}

export function importBookmarks(
  content: VaultContent,
  found: BookmarkImport,
  choice: BookmarkChoice,
  now: string,
): VaultContent {
  let result = content;
  const add = (bookmarks: readonly Bookmark[], folderId: string | null, locked: boolean) => {
    for (const bookmark of bookmarks) {
      const draft = { ...bookmark, note: '', folderId, locked };
      result = saveLink(result, crypto.randomUUID(), draft, now);
    }
  };
  if (choice.loose) add(found.loose, choice.destination, choice.locked);
  const ids = new Map<number, string>();
  found.folders.forEach(({ name, parent, bookmarks }, index) => {
    const folderId = parent === null ? choice.destination : ids.get(parent);
    if (!choice.folders.has(index) || folderId === undefined) return;
    const id = crypto.randomUUID();
    ids.set(index, id);
    // Protéger le premier niveau suffit : il protège tout ce qu'il contient.
    result = saveFolder(result, id, { name, folderId, locked: choice.locked && parent === null }, now);
    add(bookmarks, id, false);
  });
  if (new TextEncoder().encode(JSON.stringify(result)).length > maximumContent) {
    throw new BookmarkError(
      'Le coffre dépasserait la taille acceptée par Google Drive. Choisis moins de dossiers.',
    );
  }
  return result;
}

function withoutEmpty(folders: readonly BookmarkFolder[]): BookmarkFolder[] {
  const useful = folders.map((folder) => folder.bookmarks.length > 0);
  for (let index = folders.length - 1; index >= 0; index--) {
    const { parent } = folders[index];
    if (useful[index] && parent !== null) useful[parent] = true;
  }
  const places = new Map<number, number>();
  const kept: BookmarkFolder[] = [];
  folders.forEach((folder, index) => {
    if (!useful[index]) return;
    const parent = folder.parent === null ? null : places.get(folder.parent)!;
    places.set(index, kept.push({ ...folder, parent }) - 1);
  });
  return kept;
}

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decode(text: string) {
  return text
    .replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|(\w+));/gi, (whole, hex, decimal, name) => {
      if (name) return entities[name.toLowerCase()] ?? whole;
      const code = hex ? parseInt(hex, 16) : Number(decimal);
      return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    })
    .trim();
}
