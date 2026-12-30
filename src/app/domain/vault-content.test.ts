import { describe, expect, it } from 'vitest';
import {
  deleteEntry,
  emptyContent,
  EntryDraft,
  parseContent,
  restoreEntry,
  saveEntry,
} from './vault-content';

const draft: EntryDraft = {
  title: 'Banque fictive',
  login: 'camille',
  password: 'fictif-1',
  site: 'banque.example',
  category: 'Argent',
  notes: '',
  favorite: false,
};
const [monday, tuesday, wednesday] = ['2026-12-28', '2026-12-29', '2026-12-30'];
const content = saveEntry(emptyContent, 'a', draft, monday);

describe('contenu du coffre', () => {
  it('garde l’ancien mot de passe quand il change', () => {
    const once = saveEntry(content, 'a', { ...draft, password: 'fictif-2' }, tuesday);
    const twice = saveEntry(once, 'a', { ...draft, password: 'fictif-3' }, wednesday);
    expect(twice.entries).toHaveLength(1);
    expect(twice.entries[0]).toMatchObject({ password: 'fictif-3', updatedAt: wednesday });
    expect(twice.entries[0].history).toEqual([
      { password: 'fictif-2', replacedAt: wednesday },
      { password: 'fictif-1', replacedAt: tuesday },
    ]);
  });

  it('n’ajoute rien à l’historique si le mot de passe ne change pas', () => {
    const renamed = saveEntry(content, 'a', { ...draft, title: 'Autre nom' }, tuesday);
    expect(renamed.entries[0]).toMatchObject({ title: 'Autre nom', history: [] });
  });

  it('laisse une marque datée à la suppression, et la retire à l’annulation', () => {
    const deleted = deleteEntry(content, 'a', tuesday);
    expect(deleted).toEqual({ ...emptyContent, deletions: [{ id: 'a', deletedAt: tuesday }] });
    const restored = restoreEntry(deleted, content.entries[0], wednesday);
    expect(restored.entries[0]).toEqual({ ...content.entries[0], updatedAt: wednesday });
    expect(restored.deletions).toEqual([]);
  });

  it('relit un contenu passé par JSON, et un coffre de l’étape précédente', () => {
    expect(parseContent(JSON.parse(JSON.stringify(content)))).toEqual(content);
    expect(parseContent({ entries: [] })).toEqual(emptyContent);
  });

  it.each([
    null,
    {},
    { entries: [{ id: 'a' }] },
    { entries: [{ ...content.entries[0], category: 'Inconnue' }] },
    { entries: [{ ...content.entries[0], history: [{}] }] },
    { entries: [], deletions: [{ id: 'a' }] },
    {
      entries: [],
      links: [{ id: 'a', title: '', url: '', note: '', updatedAt: '', folderId: 1, locked: true }],
    },
    { entries: [], folders: [{ id: 'a', name: '', updatedAt: '', folderId: null }] },
  ])('refuse un contenu invalide (%#)', (value) => {
    expect(parseContent(value)).toBeNull();
  });
});
