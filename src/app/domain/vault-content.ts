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

/** Ce que le coffre contient une fois déchiffré. */
export interface VaultContent {
  readonly entries: readonly VaultEntry[];
  readonly deletions: readonly Deletion[];
}

export const emptyContent: VaultContent = { entries: [], deletions: [] };

/** Vérifie un contenu déchiffré. Renvoie null s'il est invalide. */
export function parseContent(value: unknown): VaultContent | null {
  if (!isRecord(value)) return null;
  // Les premiers coffres d'essai, tous vides, n'avaient pas encore de liste de suppressions.
  const { entries, deletions = [] } = value;
  if (!Array.isArray(entries) || !entries.every(isEntry)) return null;
  if (!Array.isArray(deletions) || !deletions.every((item) => hasTexts(item, ['id', 'deletedAt']))) {
    return null;
  }
  return { entries, deletions };
}

/** Crée l'entrée `id`, ou la modifie si elle existe. L'ancien mot de passe passe dans l'historique. */
export function saveEntry(
  content: VaultContent,
  id: string,
  draft: EntryDraft,
  now: string,
): VaultContent {
  const previous = content.entries.find((entry) => entry.id === id);
  let history = previous?.history ?? [];
  if (previous && previous.password !== draft.password) {
    history = [{ password: previous.password, replacedAt: now }, ...history];
  }
  return putEntry(content, { ...draft, id, updatedAt: now, history });
}

export function deleteEntry(content: VaultContent, id: string, now: string): VaultContent {
  return {
    entries: content.entries.filter((entry) => entry.id !== id),
    deletions: [...content.deletions.filter((item) => item.id !== id), { id, deletedAt: now }],
  };
}

/** Annule une suppression. La nouvelle date fait gagner l'entrée sur une suppression déjà envoyée. */
export function restoreEntry(content: VaultContent, entry: VaultEntry, now: string): VaultContent {
  return putEntry(content, { ...entry, updatedAt: now });
}

function putEntry(content: VaultContent, entry: VaultEntry): VaultContent {
  return {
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
