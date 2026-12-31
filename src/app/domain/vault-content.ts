import { EncryptedBlock, isEncryptedBlock } from './vault-envelope';

export const categories = ['Perso', 'Maison', 'Argent', 'Loisirs', 'Travail'] as const;
export type Category = (typeof categories)[number];

export interface OldPassword {
  readonly password: string;
  readonly replacedAt: string;
}

/** Ce que l'on saisit dans le formulaire. */
export interface EntryDraft {
  readonly title: string;
  readonly login: string;
  readonly password: string;
  readonly site: string;
  readonly category: Category;
  readonly notes: string;
  readonly favorite: boolean;
}

/** Une entrée du coffre. Les dates sont en ISO 8601, en UTC. */
export interface VaultEntry extends EntryDraft {
  readonly id: string;
  readonly updatedAt: string;
  /** Du plus récent au plus ancien. */
  readonly history: readonly OldPassword[];
}

/** Garde la trace d'une suppression, pour qu'un autre appareil ne fasse pas revenir l'entrée. */
export interface Deletion {
  readonly id: string;
  readonly deletedAt: string;
}

/** Ce que l'on saisit pour un lien du menu Warez. */
export interface LinkDraft {
  readonly title: string;
  readonly url: string;
  readonly note: string;
  /** Dossier qui contient le lien, ou null à la racine du menu. */
  readonly folderId: string | null;
  /** Vrai s'il faut le mot de passe maître pour voir le lien, même coffre ouvert. */
  readonly locked: boolean;
}

export interface VaultLink extends LinkDraft {
  readonly id: string;
  readonly updatedAt: string;
}

export interface FolderDraft {
  readonly name: string;
  /** Dossier qui contient celui-ci, ou null à la racine du menu. */
  readonly folderId: string | null;
  /** Vrai s'il faut le mot de passe maître pour voir le contenu. Le nom reste visible. */
  readonly locked: boolean;
}

export interface LinkFolder extends FolderDraft {
  readonly id: string;
  readonly updatedAt: string;
}

/** Clé qui rouvre le coffre quand le mot de passe maître est oublié. */
export interface RecoveryKey {
  /** Sans séparateurs. Elle ne s'affiche qu'après le mot de passe maître. */
  readonly key: string;
  /** Clé du coffre, chiffrée par `key`. Le fichier en porte une copie lisible sans l'ouvrir. */
  readonly block: EncryptedBlock;
  /** Date à laquelle la personne a dit l'avoir recopiée, ou null. */
  readonly notedAt: string | null;
}

/** Ce que le coffre contient une fois déchiffré. Les identifiants sont uniques, toutes listes réunies. */
export interface VaultContent {
  readonly entries: readonly VaultEntry[];
  readonly links: readonly VaultLink[];
  readonly folders: readonly LinkFolder[];
  readonly deletions: readonly Deletion[];
  /** Null dans un coffre d'avant la clé de secours, jusqu'à sa prochaine ouverture. */
  readonly recovery: RecoveryKey | null;
}

export const emptyContent: VaultContent = {
  entries: [],
  links: [],
  folders: [],
  deletions: [],
  recovery: null,
};

/** Vérifie un contenu déchiffré. Renvoie null s'il est invalide. */
export function parseContent(value: unknown): VaultContent | null {
  if (!isRecord(value)) return null;
  // Un coffre créé avant le menu Warez n'a ni liens ni dossiers, et les premiers aucune suppression.
  const { entries, links = [], folders = [], deletions = [], recovery = null } = value;
  if (!Array.isArray(entries) || !entries.every(isEntry)) return null;
  if (!Array.isArray(links) || !links.every(isLink)) return null;
  if (!Array.isArray(folders) || !folders.every(isFolder)) return null;
  if (!Array.isArray(deletions) || !deletions.every((item) => hasTexts(item, ['id', 'deletedAt']))) {
    return null;
  }
  if (recovery !== null && !isRecovery(recovery)) return null;
  return { entries, links, folders, deletions, recovery };
}

/** Crée l'entrée `id`, ou la modifie si elle existe. L'ancien mot de passe passe dans l'historique. */
export function saveEntry(
  content: VaultContent,
  id: string,
  draft: EntryDraft,
  now: string,
): VaultContent {
  const previous = content.entries.find((entry) => entry.id === id);
  const updatedAt = laterThan(previous?.updatedAt, now);
  let history = previous?.history ?? [];
  if (previous && previous.password !== draft.password) {
    history = [{ password: previous.password, replacedAt: updatedAt }, ...history];
  }
  return putEntry(content, { ...draft, id, updatedAt, history });
}

export function deleteEntry(content: VaultContent, id: string, now: string): VaultContent {
  const previous = content.entries.find((entry) => entry.id === id);
  const deletedAt = laterThan(previous?.updatedAt, now);
  return {
    ...content,
    entries: content.entries.filter((entry) => entry.id !== id),
    deletions: [...content.deletions.filter((item) => item.id !== id), { id, deletedAt }],
  };
}

/** Annule une suppression. La nouvelle date fait gagner l'entrée sur une suppression déjà envoyée. */
export function restoreEntry(content: VaultContent, entry: VaultEntry, now: string): VaultContent {
  const deletion = content.deletions.find((item) => item.id === entry.id);
  return putEntry(content, { ...entry, updatedAt: laterThan(deletion?.deletedAt, now) });
}

/** Un appareil à l'heure en retard doit quand même pouvoir remplacer ce qu'il a sous les yeux. */
export function laterThan(previous: string | undefined, now: string) {
  if (!previous || now > previous) return now;
  return new Date(Date.parse(previous) + 1).toISOString();
}

function putEntry(content: VaultContent, entry: VaultEntry): VaultContent {
  return {
    ...content,
    entries: [...content.entries.filter((item) => item.id !== entry.id), entry],
    deletions: content.deletions.filter((item) => item.id !== entry.id),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function hasTexts(value: unknown, names: readonly string[]) {
  return isRecord(value) && names.every((name) => typeof value[name] === 'string');
}

function isRecovery(value: unknown): value is RecoveryKey {
  return (
    isRecord(value) &&
    typeof value['key'] === 'string' &&
    isEncryptedBlock(value['block']) &&
    (value['notedAt'] === null || typeof value['notedAt'] === 'string')
  );
}

function isLink(value: unknown): value is VaultLink {
  return hasTexts(value, ['id', 'title', 'url', 'note', 'updatedAt']) && hasPlace(value);
}

function isFolder(value: unknown): value is LinkFolder {
  return hasTexts(value, ['id', 'name', 'updatedAt']) && hasPlace(value);
}

function hasPlace(value: unknown) {
  if (!isRecord(value) || typeof value['locked'] !== 'boolean') return false;
  return value['folderId'] === null || typeof value['folderId'] === 'string';
}

function isEntry(value: unknown): value is VaultEntry {
  return (
    hasTexts(value, ['id', 'title', 'login', 'password', 'site', 'notes', 'updatedAt']) &&
    isRecord(value) &&
    categories.some((category) => category === value['category']) &&
    typeof value['favorite'] === 'boolean' &&
    Array.isArray(value['history']) &&
    value['history'].every((item) => hasTexts(item, ['password', 'replacedAt']))
  );
}
