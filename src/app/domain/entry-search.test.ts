import { expect, it } from 'vitest';
import { availableFilters, findEntries } from './entry-search';
import { Category, emptyContent, saveEntry } from './vault-content';

const examples: [string, string, string, Category, boolean][] = [
  ['Forum vélo', 'camille_roule', 'velo.example', 'Loisirs', false],
  ['Épicerie', 'camille', 'epicerie.example', 'Maison', true],
  ['Banque', '1840-22', 'banque.example', 'Argent', false],
];
const { entries } = examples.reduce((content, [title, login, site, category, favorite]) => {
  const draft = { title, login, site, category, favorite, password: 'secret-fictif', notes: 'note' };
  return saveEntry(content, title, draft, '2026-12-29');
}, emptyContent);
const titles = (query: string, filter: Parameters<typeof findEntries>[2] = 'Tout') =>
  findEntries(entries, query, filter).map((entry) => entry.title);

it('trie selon l’alphabet français', () => {
  expect(titles('')).toEqual(['Banque', 'Épicerie', 'Forum vélo']);
});

it('cherche sans accent ni casse, dans le nom, l’identifiant et le site', () => {
  expect(titles(' VELO ')).toEqual(['Forum vélo']);
  expect(titles('1840')).toEqual(['Banque']);
  expect(titles('epicerie.ex')).toEqual(['Épicerie']);
});

it('ne cherche pas dans les mots de passe', () => {
  expect(titles('secret')).toEqual([]);
});

it('combine la recherche et la catégorie', () => {
  expect(titles('camille', 'Favoris')).toEqual(['Épicerie']);
  expect(titles('camille', 'Argent')).toEqual([]);
  expect(availableFilters(entries)).toEqual(['Tout', 'Favoris', 'Maison', 'Argent', 'Loisirs']);
});
