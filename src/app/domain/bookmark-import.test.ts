import { describe, expect, it } from 'vitest';
import { BookmarkChoice, importBookmarks, readBookmarks } from './bookmark-import';
import { LinkTree, saveLink } from './links';
import { emptyContent } from './vault-content';

const file = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
    <DT><H3 ADD_DATE="1" PERSONAL_TOOLBAR_FOLDER="true">Barre de favoris</H3>
    <DL><p>
        <DT><A HREF="https://forum.example/?a=1&amp;b=2" ADD_DATE="1" ICON="data:image/png;base64,AA>=">Forum &lt;v&#233;lo&gt;</A>
        <DT><H3>Vide</H3>
        <DL><p>
        </DL><p>
        <DT><H3>Musique</H3>
        <DL><p>
            <DT><H3>Vinyles</H3>
            <DL><p>
                <DT><A HREF="https://vinyles.example/"></A>
            </DL><p>
            <DT><A HREF="https://radio.example/">Radio</A>
            <DD>Une description
        </DL><p>
        <HR>
        <DT><A HREF="javascript:alert(1)">Script</A>
    </DL><p>
    <DT><A HREF="https://forum.example/?a=1&amp;b=2">Encore le forum</A>
    <DT><A HREF="https://connu.example/">Connu</A>
    <DT><A HREF="https://seul.example/">Seul</A>
</DL><p>`;

const known = saveLink(
  emptyContent,
  'connu',
  { title: 'Connu', url: 'https://connu.example/', note: '', folderId: null, locked: false },
  '2026-12-01T10:00:00.000Z',
);
const now = '2026-12-30T10:00:00.000Z';

describe('import des favoris', () => {
  const found = readBookmarks(file, known);

  it('lit les dossiers, les sous-dossiers et les titres', () => {
    expect(found.loose).toEqual([{ title: 'Seul', url: 'https://seul.example/' }]);
    expect(found.folders).toEqual([
      {
        name: 'Barre de favoris',
        parent: null,
        depth: 0,
        bookmarks: [{ title: 'Forum <vélo>', url: 'https://forum.example/?a=1&b=2' }],
      },
      {
        name: 'Musique',
        parent: 0,
        depth: 1,
        bookmarks: [{ title: 'Radio', url: 'https://radio.example/' }],
      },
      {
        name: 'Vinyles',
        parent: 1,
        depth: 2,
        bookmarks: [{ title: 'vinyles.example', url: 'https://vinyles.example/' }],
      },
    ]);
    expect(found).toMatchObject({ duplicates: 2, unsupported: 1 });
  });

  const run = (choice: Partial<BookmarkChoice>) =>
    importBookmarks(
      known,
      found,
      { folders: new Set([0, 1, 2]), loose: true, destination: null, locked: false, ...choice },
      now,
    );

  it('range les liens dans leurs dossiers', () => {
    const tree = new LinkTree(run({}));
    const radio = tree.search('radio', true).links[0];
    expect(tree.path(radio).map((folder) => folder.name)).toEqual(['Barre de favoris', 'Musique']);
    expect(readBookmarks(file, run({}))).toMatchObject({ loose: [], folders: [], duplicates: 6 });
  });

  it('protège tout l’import si on le demande', () => {
    const tree = new LinkTree(run({ locked: true }));
    expect(tree.search('radio', false).links).toEqual([]);
    expect(tree.search('seul', false).links).toEqual([]);
    expect(tree.search('vinyles', false).folders).toEqual([]);
    expect(tree.search('connu', false).links).toHaveLength(1);
  });

  it('ignore les dossiers décochés et leur contenu', () => {
    const result = run({ folders: new Set([0, 2]), loose: false });
    expect(result.folders.map((folder) => folder.name)).toEqual(['Barre de favoris']);
    expect(result.links).toHaveLength(2);
  });

  it('refuse un autre fichier, et un coffre trop gros pour Drive', () => {
    expect(() => readBookmarks('<p>Bonjour</p>', known)).toThrow('Aucun favori trouvé');
    const lines = Array.from(
      { length: 4000 },
      (_, index) => `<DT><A HREF="https://site.example/${index}">${'a'.repeat(80)}</A>`,
    );
    const huge = readBookmarks(`<DL>${lines.join('\n')}</DL>`, emptyContent);
    const choice = { folders: new Set<number>(), loose: true, destination: null, locked: false };
    expect(() => importBookmarks(emptyContent, huge, choice, now)).toThrow('Google Drive');
  });
});
