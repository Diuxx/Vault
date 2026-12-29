import { Deletion, OldPassword, restoreEntry, VaultContent, VaultEntry } from './vault-content';

/**
 * Réunit deux versions d'un coffre. Pour chaque entrée, la modification la plus récente gagne et
 * l'autre mot de passe reste dans l'historique. Le résultat ne dépend pas de l'ordre des arguments,
 * pour que deux appareils arrivent au même contenu.
 */
export function mergeContents(a: VaultContent, b: VaultContent): VaultContent {
  const deletions = new Map<string, Deletion>();
  for (const deletion of [...a.deletions, ...b.deletions]) {
    const known = deletions.get(deletion.id);
    if (!known || deletion.deletedAt > known.deletedAt) deletions.set(deletion.id, deletion);
  }
  const entries = new Map<string, VaultEntry>();
  for (const entry of [...a.entries, ...b.entries]) {
    const known = entries.get(entry.id);
    entries.set(entry.id, known ? mergeEntries(known, entry) : entry);
  }
  for (const entry of entries.values()) {
    const deletion = deletions.get(entry.id);
    if (!deletion) continue;
    if (deletion.deletedAt >= entry.updatedAt) entries.delete(entry.id);
    else deletions.delete(entry.id);
  }
  return { entries: [...entries.values()], deletions: [...deletions.values()] };
}

/**
 * Ajoute au coffre ouvert les entrées d'une sauvegarde. Une entrée supprimée depuis revient ;
 * une entrée présente des deux côtés garde sa version la plus récente.
 */
export function restoreBackup(content: VaultContent, backup: VaultContent, now: string): VaultContent {
  const kept = new Set(content.entries.map((entry) => entry.id));
  const missing = backup.entries.filter((entry) => !kept.has(entry.id));
  const restored = missing.reduce((result, entry) => restoreEntry(result, entry, now), content);
  // Les suppressions de la sauvegarde ne doivent rien retirer du coffre.
  return mergeContents(restored, { entries: backup.entries, deletions: [] });
}

/** Compare deux contenus, sans tenir compte de l'ordre des entrées ni de celui des champs. */
export function isSameContent(a: VaultContent, b: VaultContent) {
  return serialize(sortById(a)) === serialize(sortById(b));
}

function mergeEntries(a: VaultEntry, b: VaultEntry): VaultEntry {
  const [winner, loser] = isNewer(a, b) ? [a, b] : [b, a];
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

function isNewer(a: VaultEntry, b: VaultEntry) {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt;
  // À date égale, il faut un choix identique sur tous les appareils, quel que soit l'historique réuni.
  return serialize({ ...a, history: [] }) >= serialize({ ...b, history: [] });
}

function byMostRecent(a: OldPassword, b: OldPassword) {
  const [first, second] = [b.replacedAt + b.password, a.replacedAt + a.password];
  return first < second ? -1 : first > second ? 1 : 0;
}

function sortById(content: VaultContent): VaultContent {
  const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return {
    entries: [...content.entries].sort(byId),
    deletions: [...content.deletions].sort(byId),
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
