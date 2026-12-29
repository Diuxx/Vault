import { EntryDraft, saveEntry, VaultContent } from './vault-content';

/** Noms de colonnes de Chrome, Firefox, Safari, Bitwarden, KeePassXC et leurs proches. */
const columns = {
  title: ['name', 'title'],
  site: ['url', 'login_uri', 'website'],
  login: ['username', 'login_username', 'email'],
  password: ['password', 'login_password'],
  notes: ['note', 'notes', 'extra'],
  favorite: ['favorite', 'fav'],
  oneTimeCode: ['otpauth', 'login_totp', 'totp', 'otpsecret'],
} as const;

export interface CsvImport {
  /** Entrées à créer. */
  readonly drafts: readonly EntryDraft[];
  /** Déjà dans le coffre ou répétées dans le fichier. */
  readonly duplicates: number;
  /** Lignes sans mot de passe, comme les notes ou les cartes de paiement. */
  readonly withoutPassword: number;
  /** Entrées dont le code à usage unique n'est pas repris. */
  readonly oneTimeCodes: number;
}

export class CsvError extends Error {}

/** Lit un export sans rien enregistrer. `content` sert à écarter ce que le coffre contient déjà. */
export function readCsvExport(text: string, content: VaultContent): CsvImport {
  const [header = [], ...rows] = parseCsv(text);
  const names = header.map((name) => name.trim().toLowerCase());
  const read = (row: readonly string[], field: keyof typeof columns) => {
    for (const name of columns[field]) {
      const value = row[names.indexOf(name)];
      if (value?.trim()) return value;
    }
    return '';
  };
  if (!columns.password.some((name) => names.includes(name))) {
    throw new CsvError(
      'Aucune colonne de mots de passe trouvée. Choisis un export CSV de navigateur ou de gestionnaire.',
    );
  }

  const known = new Set(content.entries.map(identify));
  const drafts: EntryDraft[] = [];
  let [duplicates, withoutPassword, oneTimeCodes] = [0, 0, 0];
  for (const row of rows) {
    const password = read(row, 'password');
    if (!password) {
      withoutPassword++;
      continue;
    }
    // Bitwarden réunit plusieurs adresses dans la même case.
    const site = read(row, 'site')
      .split(/,(?=\w+:\/\/)/)[0]
      .trim();
    const login = read(row, 'login').trim();
    const draft: EntryDraft = {
      title: read(row, 'title').trim() || hostOf(site) || login || 'Sans nom',
      login,
      password,
      site,
      category: 'Perso',
      notes: read(row, 'notes').trim(),
      favorite: ['1', 'true'].includes(read(row, 'favorite').trim().toLowerCase()),
    };
    if (known.has(identify(draft))) {
      duplicates++;
      continue;
    }
    known.add(identify(draft));
    if (read(row, 'oneTimeCode')) oneTimeCodes++;
    drafts.push(draft);
  }
  return { drafts, duplicates, withoutPassword, oneTimeCodes };
}

export function importEntries(
  content: VaultContent,
  drafts: readonly EntryDraft[],
  now: string,
): VaultContent {
  return drafts.reduce((result, draft) => saveEntry(result, crypto.randomUUID(), draft, now), content);
}

/** Deux entrées du même site, avec les mêmes identifiant et mot de passe, n'en font qu'une. */
function identify({ title, site, login, password }: EntryDraft) {
  return JSON.stringify([hostOf(site) || site || title, login, password]);
}

function hostOf(site: string) {
  // On saisit souvent une adresse sans « https:// ».
  const address = /^\w+:\/\//.test(site) ? site : `https://${site}`;
  return URL.canParse(address) ? new URL(address).hostname.replace(/^www\./, '') : '';
}

/** Découpe un CSV (RFC 4180). Un champ entre guillemets peut contenir séparateurs et sauts de ligne. */
function parseCsv(text: string) {
  const source = text.replace(/^\uFEFF/, '');
  const firstLine = source.split(/\r?\n/, 1)[0];
  // Un tableur français enregistre avec des points-virgules.
  const separator = firstLine.includes(',') ? ',' : ';';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const endRow = () => {
    row.push(field);
    if (row.some((value) => value !== '')) rows.push(row);
    [row, field] = [[], ''];
  };
  for (let index = 0; index < source.length; index++) {
    const character = source[index];
    if (quoted) {
      if (character !== '"') field += character;
      else if (source[index + 1] === '"') field += source[++index];
      else quoted = false;
    } else if (character === '"' && field === '') quoted = true;
    else if (character === separator) {
      row.push(field);
      field = '';
    } else if (character === '\n') endRow();
    else if (character !== '\r') field += character;
  }
  if (quoted) throw new CsvError('Ce fichier CSV est incomplet : un guillemet n’est pas refermé.');
  endRow();
  return rows;
}
