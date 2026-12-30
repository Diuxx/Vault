import { categories, Category, VaultEntry } from './vault-content';

export type EntryFilter = 'Tout' | 'Favoris' | Category;

/** Filtres utiles : une catégorie sans entrée n'est pas proposée. */
export function availableFilters(entries: readonly VaultEntry[]): EntryFilter[] {
  const used = categories.filter((category) => entries.some((entry) => entry.category === category));
  return ['Tout', 'Favoris', ...used];
}

/** Cherche dans le nom, l'identifiant et le site, sans tenir compte des accents. Trie par nom. */
export function findEntries(entries: readonly VaultEntry[], query: string, filter: EntryFilter) {
  const text = simplify(query.trim());
  return entries
    .filter((entry) => matchesFilter(entry, filter))
    .filter((entry) =>
      [entry.title, entry.login, entry.site].some((field) => simplify(field).includes(text)),
    )
    .sort((a, b) => a.title.localeCompare(b.title, 'fr'));
}

function matchesFilter(entry: VaultEntry, filter: EntryFilter) {
  if (filter === 'Tout') return true;
  return filter === 'Favoris' ? entry.favorite : entry.category === filter;
}

export function simplify(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}
