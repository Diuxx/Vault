import { describe, expect, it } from 'vitest';
import { deleteLinks, LinkTree, restoreLinks, saveFolder, saveLink } from './links';
import { isSameContent, mergeContents, restoreBackup } from './merge';
import { deleteEntry, emptyContent, restoreEntry, saveEntry, VaultContent } from './vault-content';

const day = (number: number) => `2026-12-${String(number).padStart(2, '0')}T10:00:00.000Z`;
const link = (content: VaultContent, id: string, folderId: string | null = null, more = {}, date = 1) =>
  saveLink(
    content,
    id,
    { title: id, url: `https://${id}.example/`, note: '', folderId, locked: false, ...more },
    day(date),
  );
const folder = (
  content: VaultContent,
  id: string,
  folderId: string | null = null,
  locked = false,
  date = 1,
) => saveFolder(content, id, { name: id, folderId, locked }, day(date));

/** prive (protégé) > archives > secret ; jeux > forum ; accueil à la racine. */
let shared = folder(emptyContent, 'prive', null, true);
shared = folder(shared, 'archives', 'prive');
shared = folder(shared, 'jeux');
shared = link(link(link(shared, 'secret', 'archives'), 'forum', 'jeux'), 'accueil');

const names = (items: readonly { id: string }[]) => items.map((item) => item.id).sort();
const merge = (a: VaultContent, b: VaultContent) => {
  const result = mergeContents(a, b);
  expect(isSameContent(result, mergeContents(b, a))).toBe(true);
  expect(isSameContent(mergeContents(result, a), result)).toBe(true);
  expect(isSameContent(mergeContents(result, b), result)).toBe(true);
  return result;
};

describe('LinkTree', () => {
  const tree = new LinkTree(shared);

  it('range et trie', () => {
    expect(names(tree.foldersIn(null))).toEqual(['jeux', 'prive']);
    expect(names(tree.linksIn(null))).toEqual(['accueil']);
    expect(tree.path(tree.link('secret')!).map((one) => one.id)).toEqual(['prive', 'archives']);
  });

  it('protège tout ce que contient un dossier protégé, mais laisse voir son nom', () => {
    expect(tree.isProtected(tree.link('secret')!)).toBe(true);
    expect(tree.isSheltered(tree.folder('archives')!)).toBe(true);
    expect(tree.isSheltered(tree.folder('prive')!)).toBe(false);
    expect(tree.isProtected(tree.link('forum')!)).toBe(false);
  });

  it('ne trouve ni ne propose rien de masqué', () => {
    expect(tree.search('secret', false)).toEqual({ links: [], folders: [] });
    expect(tree.search('archives', false).folders).toEqual([]);
    expect(names(tree.search('SÉCRET', true).links)).toEqual(['secret']);
    const locked = new LinkTree(link(shared, 'accueil', null, { locked: true }, 2));
    expect(locked.search('accueil', false).links).toEqual([]);
    const ids = (visible: boolean) => tree.choices(visible).map(({ folder: { id } }) => id);
    expect(ids(false)).toEqual(['jeux', 'prive']);
    expect(ids(true)).toEqual(['jeux', 'prive', 'archives']);
  });

  it('ne propose pas de ranger un dossier dans son propre contenu', () => {
    expect(tree.choices(true, tree.folder('prive')).map((one) => one.folder.id)).toEqual(['jeux']);
  });
});

describe('suppression et fusion des liens', () => {
  it('supprime un dossier avec son contenu, puis annule', () => {
    const tree = new LinkTree(shared);
    const selection = tree.select(tree.folder('prive')!);
    const deleted = deleteLinks(shared, selection, day(2));
    expect(names(deleted.links)).toEqual(['accueil', 'forum']);
    expect(names(deleted.folders)).toEqual(['jeux']);
    expect(isSameContent(merge(shared, deleted), deleted)).toBe(true);
    const restored = restoreLinks(deleted, selection, day(3));
    expect(names(merge(deleted, restored).links)).toEqual(['accueil', 'forum', 'secret']);
  });

  it('laisse les liens en place quand les entrées changent', () => {
    const draft = { title: 'a', login: '', password: 'p', site: '', notes: '', favorite: false };
    const added = saveEntry(shared, 'a', { ...draft, category: 'Perso' }, day(2));
    const deleted = deleteEntry(added, 'a', day(3));
    const restored = restoreEntry(deleted, added.entries[0], day(4));
    for (const content of [added, deleted, restored]) {
      expect(content.links).toEqual(shared.links);
      expect(content.folders).toEqual(shared.folders);
    }
  });

  it('réunit deux appareils et garde la modification la plus récente', () => {
    const result = merge(
      link(link(shared, 'a'), 'forum', 'jeux', { title: 'téléphone' }, 2),
      link(link(shared, 'b'), 'forum', 'jeux', { title: 'pc' }, 3),
    );
    expect(names(result.links)).toEqual(['a', 'accueil', 'b', 'forum', 'secret']);
    expect(new LinkTree(result).link('forum')?.title).toBe('pc');
  });

  it('garde masqué ce qui a été ajouté dans un dossier supprimé ailleurs', () => {
    const tree = new LinkTree(shared);
    const deleted = deleteLinks(shared, tree.select(tree.folder('prive')!), day(3));
    const added = folder(link(shared, 'ajout', 'prive', {}, 2), 'sous', 'prive', false, 2);
    const result = new LinkTree(merge(deleted, added));
    expect(names(result.linksIn(null))).toEqual(['accueil', 'ajout']);
    expect(result.isProtected(result.link('ajout')!)).toBe(true);
    expect(result.isSheltered(result.folder('sous')!)).toBe(true);
    expect(result.placeOf(result.link('ajout')!)).toEqual({ folderId: null, locked: true });
  });

  it('retrouve deux dossiers rangés l’un dans l’autre', () => {
    const start = link(folder(folder(emptyContent, 'a'), 'b'), 'lien', 'b');
    const result = new LinkTree(
      merge(folder(start, 'a', 'b', false, 2), folder(start, 'b', 'a', false, 2)),
    );
    expect(names(result.foldersIn(null))).toEqual(['a']);
    expect(names(result.foldersIn('a'))).toEqual(['b']);
    expect(names(result.linksIn('b'))).toEqual(['lien']);
    expect(result.choices(true)).toHaveLength(2);
  });

  it('retrouve les liens d’une sauvegarde sans toucher aux plus récents', () => {
    const tree = new LinkTree(shared);
    const deleted = deleteLinks(shared, tree.select(tree.folder('prive')!), day(2));
    const current = link(deleted, 'forum', null, { title: 'nouveau' }, 3);
    const result = restoreBackup(current, shared, day(4));
    expect(names(result.links)).toEqual(['accueil', 'forum', 'secret']);
    expect(names(result.folders)).toEqual(['archives', 'jeux', 'prive']);
    expect(new LinkTree(result).link('forum')?.title).toBe('nouveau');
  });
});
