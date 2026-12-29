import { describe, expect, it } from 'vitest';
import { isSameContent, mergeContents } from './merge';
import { deleteEntry, emptyContent, restoreEntry, saveEntry, VaultContent } from './vault-content';

const day = (number: number) => `2026-12-${String(number).padStart(2, '0')}T10:00:00.000Z`;
const save = (content: VaultContent, id: string, password: string, date: string) => {
  const draft = { title: id, login: '', password, site: '', notes: '', favorite: false };
  return saveEntry(content, id, { ...draft, category: 'Perso' }, date);
};
const shared = save(emptyContent, 'banque', 'initial', day(1));

/** Vérifie au passage que les deux appareils arrivent au même résultat. */
function merge(a: VaultContent, b: VaultContent) {
  const result = mergeContents(a, b);
  expect(isSameContent(result, mergeContents(b, a))).toBe(true);
  expect(isSameContent(mergeContents(result, a), result)).toBe(true);
  expect(isSameContent(mergeContents(result, b), result)).toBe(true);
  return result;
}
const passwords = (content: VaultContent) =>
  content.entries.flatMap((entry) => [entry.password, ...entry.history.map((old) => old.password)]);

describe('mergeContents', () => {
  it('réunit les entrées ajoutées de chaque côté', () => {
    const result = merge(save(shared, 'forum', 'a', day(2)), save(shared, 'mail', 'b', day(3)));
    expect(result.entries.map((entry) => entry.id).sort()).toEqual(['banque', 'forum', 'mail']);
  });

  it('garde le mot de passe le plus récent et place l’autre dans l’historique', () => {
    const result = merge(
      save(shared, 'banque', 'téléphone', day(2)),
      save(shared, 'banque', 'pc', day(3)),
    );
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0].password).toBe('pc');
    expect(passwords(result).sort()).toEqual(['initial', 'pc', 'téléphone']);
  });

  it('n’ajoute rien quand un côté est seulement en retard', () => {
    const newer = save(shared, 'banque', 'nouveau', day(2));
    expect(isSameContent(merge(shared, newer), newer)).toBe(true);
  });

  it('applique une suppression plus récente, sans faire revenir l’entrée', () => {
    expect(merge(shared, deleteEntry(shared, 'banque', day(2))).entries).toEqual([]);
  });

  it('garde une entrée modifiée ou restaurée après sa suppression', () => {
    const deleted = deleteEntry(shared, 'banque', day(2));
    const edited = merge(deleted, save(shared, 'banque', 'nouveau', day(3)));
    expect(edited).toMatchObject({ entries: [{ password: 'nouveau' }], deletions: [] });
    const restored = restoreEntry(deleted, shared.entries[0], day(3));
    expect(merge(deleted, restored).entries).toHaveLength(1);
  });

  it('laisse un appareil en retard d’une heure remplacer ce qu’il voit', () => {
    const early = save(shared, 'banque', 'nouveau', '2026-11-01T10:00:00.000Z');
    expect(merge(shared, early).entries[0].password).toBe('nouveau');
    expect(merge(shared, deleteEntry(shared, 'banque', '2026-11-01T10:00:00.000Z')).entries).toEqual([]);
  });

  it('ne perd aucun mot de passe quand trois appareils se synchronisent au hasard', () => {
    let seed = 7;
    const random = (limit: number) => (seed = (seed * 48271) % 2147483647) % limit;
    for (let round = 0; round < 200; round++) {
      const devices = [emptyContent, emptyContent, emptyContent];
      const written = new Set<string>();
      for (let step = 0; step < 15; step++) {
        const device = random(3);
        if (random(3)) {
          const password = `${round}-${step}`;
          written.add(password);
          devices[device] = save(devices[device], `e${random(3)}`, password, day(1 + random(20)));
        } else {
          devices[device] = merge(devices[device], devices[random(3)]);
        }
      }
      const results = [
        merge(merge(devices[0], devices[1]), devices[2]),
        merge(devices[0], merge(devices[1], devices[2])),
      ];
      for (const result of results) expect(new Set(passwords(result))).toEqual(written);
    }
  });
});
