import { restoreLinks } from './links';
import {
  Deletion,
  OldPassword,
  RecoveryKey,
  restoreEntry,
  VaultContent,
  VaultEntry,
} from './vault-content';

interface Dated {
  readonly id: string;
  readonly updatedAt: string;
}

/**
 * Réunit deux versions d'un coffre. Pour chaque élément, la modification la plus récente gagne ;
 * l'autre mot de passe d'une entrée reste dans son historique. Le résultat ne dépend pas de l'ordre des arguments,
 * pour que deux appareils arrivent au même contenu.
 */
export function mergeContents(a: VaultContent, b: VaultContent): VaultContent {
  const deletions = new Map<string, Deletion>();
  for (const deletion of [...a.deletions, ...b.deletions]) {
    const known = deletions.get(deletion.id);
    if (!known || deletion.deletedAt > known.deletedAt) deletions.set(deletion.id, deletion);
  }
  return {
    entries: mergeItems([...a.entries, ...b.entries], deletions, mergeEntries),
    links: mergeItems([...a.links, ...b.links], deletions, newest),
    folders: mergeItems([...a.folders, ...b.folders], deletions, newest),
    deletions: [...deletions.values()],
    recovery: mergeRecovery(a.recovery, b.recovery),
  };
}

/**
 * Les appareils d'un même coffre ont la même clé de secours, mais l'ont chiffrée chacun de leur côté :
 * garder un des deux blocs, le même partout. Une clé notée sur un appareil l'est pour tous.
 */
function mergeRecovery(a: RecoveryKey | null, b: RecoveryKey | null) {
  if (!a || !b) return a ?? b;
  const [winner, loser] = a.block.iv <= b.block.iv ? [a, b] : [b, a];
  if (winner.key !== loser.key || !loser.notedAt) return winner;
  const notedAt = winner.notedAt && winner.notedAt > loser.notedAt ? winner.notedAt : loser.notedAt;
  return { ...winner, notedAt };
}

/** Réunit les éléments de même identifiant, puis départage chacun avec sa suppression éventuelle. */
function mergeItems<T extends Dated>(
  items: readonly T[],
  deletions: Map<string, Deletion>,
  merge: (a: T, b: T) => T,
) {
  const merged = new Map<string, T>();
  for (const item of items) {
    const known = merged.get(item.id);
    merged.set(item.id, known ? merge(known, item) : item);
  }
  for (const item of merged.values()) {
    const deletion = deletions.get(item.id);
    if (!deletion) continue;
    if (deletion.deletedAt >= item.updatedAt) merged.delete(item.id);
    else deletions.delete(item.id);
  }
  return [...merged.values()];
}

/**
 * Ajoute au coffre ouvert le contenu d'une sauvegarde. Un élément supprimé depuis revient ;
 * un élément présent des deux côtés garde sa version la plus récente.
 */
export function restoreBackup(content: VaultContent, backup: VaultContent, now: string): VaultContent {
  const missing = <T extends Dated>(saved: readonly T[], kept: readonly T[]) => {
    const ids = new Set(kept.map((item) => item.id));
    return saved.filter((item) => !ids.has(item.id));
  };
  const links = missing(backup.links, content.links);
  const folders = missing(backup.folders, content.folders);
  const restored = missing(backup.entries, content.entries).reduce(
    (result, entry) => restoreEntry(result, entry, now),
    restoreLinks(content, { links, folders }, now),
  );
  // Les suppressions de la sauvegarde ne doivent rien retirer du coffre, et sa clé de secours
  // n'ouvre peut-être que l'ancien fichier.
  return mergeContents(restored, { ...backup, deletions: [], recovery: null });
}

/** Compare deux contenus, sans tenir compte de l'ordre des éléments ni de celui des champs. */
export function isSameContent(a: VaultContent, b: VaultContent) {
  return serialize(sortById(a)) === serialize(sortById(b));
}

function mergeEntries(a: VaultEntry, b: VaultEntry): VaultEntry {
  const winner = newest(a, b);
  const loser = winner === a ? b : a;
  const replaced = { password: loser.password, replacedAt: winner.updatedAt };
  const older = [...winner.history, ...loser.history];
  const known = [winner, ...older].some((item) => item.password === loser.password);
  // Un mot de passe remplacé des deux côtés ne garde qu'une ligne, la plus récente.
  const history = new Map<string, OldPassword>();
  for (const old of known ? older : [replaced, ...older]) {
    const other = history.get(old.password);
    if (!other || old.replacedAt > other.replacedAt) history.set(old.password, old);
  }
  return { ...winner, history: [...history.values()].sort(byMostRecent) };
}

function newest<T extends Dated>(a: T, b: T) {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt ? a : b;
  // À date égale, il faut un choix identique sur tous les appareils, quel que soit l'historique réuni.
  return serialize({ ...a, history: [] }) >= serialize({ ...b, history: [] }) ? a : b;
}

function byMostRecent(a: OldPassword, b: OldPassword) {
  const [first, second] = [b.replacedAt + b.password, a.replacedAt + a.password];
  return first < second ? -1 : first > second ? 1 : 0;
}

function sortById(content: VaultContent): VaultContent {
  const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return {
    entries: [...content.entries].sort(byId),
    links: [...content.links].sort(byId),
    folders: [...content.folders].sort(byId),
    deletions: [...content.deletions].sort(byId),
    recovery: content.recovery,
  };
}

/** JSON dont les champs sont triés. */
function serialize(value: unknown) {
  return JSON.stringify(value, (_key, item) =>
    typeof item === 'object' && item !== null && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1)))
      : item,
  );
}
