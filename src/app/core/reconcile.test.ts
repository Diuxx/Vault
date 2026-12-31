import { beforeAll, describe, expect, it } from 'vitest';
import { markRecoveryNoted } from '../domain/recovery-key';
import { saveLink } from '../domain/links';
import { emptyContent, saveEntry, VaultContent } from '../domain/vault-content';
import { markOf } from '../domain/vault-envelope';
import { DeriveKey } from './argon2';
import { reconcile } from './reconcile';
import {
  createVault,
  ensureRecovery,
  OpenedVault,
  openVault,
  openWithRecoveryKey,
  updateVault,
} from './vault-crypto';

// Argon2id a ses propres tests : ici, une dérivation instantanée suffit.
const derive: DeriveKey = async (text, salt) =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text + salt)));

const add = (content: VaultContent, id: string) =>
  saveEntry(
    content,
    id,
    { title: id, login: '', password: id, site: '', category: 'Perso', notes: '', favorite: false },
    '2026-12-29T10:00:00.000Z',
  );
const edit = (vault: OpenedVault, id: string) => updateVault(vault, add(vault.content, id));
const rekey = (vault: OpenedVault, password: string) => createVault(password, vault.content, derive);
const ids = (vault: OpenedVault) => vault.content.entries.map((entry) => entry.id).sort();

let base: OpenedVault;
beforeAll(async () => {
  base = await createVault('ancien', emptyContent, derive);
});
const run = (local: OpenedVault, remote: OpenedVault, password?: string) =>
  reconcile(local, remote.envelope, markOf(base.envelope), derive, password);

describe('reconcile', () => {
  it('ne fait rien si les fichiers sont identiques', async () => {
    expect(await run(base, base)).toMatchObject({ vault: base, push: false, merged: false });
  });

  it('envoie quand seul l’appareil a changé', async () => {
    const local = await edit(base, 'a');
    expect(await run(local, base)).toMatchObject({ vault: local, push: true, merged: false });
  });

  it('reçoit sans renvoyer quand seul Drive a changé', async () => {
    const remote = await edit(base, 'a');
    const result = await run(base, remote);
    expect(result).toMatchObject({ push: false, merged: false });
    expect(result.vault.envelope).toEqual(remote.envelope);
  });

  it('garde la version du fichier de Drive quand il a des liens', async () => {
    const link = {
      title: 'Forum',
      url: 'https://forum.example/',
      note: '',
      folderId: null,
      locked: false,
    };
    const content = saveLink(base.content, 'l', link, '2026-12-29T10:00:00.000Z');
    const remote = await updateVault(base, content);
    const { vault, push } = await run(base, remote);
    expect(push).toBe(false);
    expect(vault.envelope).toEqual(remote.envelope);
    expect(vault.envelope.version).toBe(3);
  });

  it('réunit deux changements', async () => {
    const result = await run(await edit(base, 'a'), await edit(base, 'b'));
    expect(ids(result.vault)).toEqual(['a', 'b']);
    expect(result).toMatchObject({ push: true, merged: true });
  });

  it('refuse un fichier de Drive abîmé', async () => {
    const remote = await edit(base, 'a');
    const content = { ...remote.envelope.content, data: base.envelope.content.data };
    const file = { ...remote.envelope, content };
    await expect(reconcile(base, file, null, derive)).rejects.toMatchObject({ code: 'damaged' });
  });

  it('garde une clé qui s’ouvre et répare Drive si la sienne est abîmée', async () => {
    const other = await rekey(base, 'autre');
    const damage = ({ envelope }: OpenedVault) => ({
      ...envelope,
      kdf: other.envelope.kdf,
      key: { ...envelope.key, data: other.envelope.key.data },
    });
    for (const remote of [base, await edit(base, 'a')]) {
      const { vault, push } = await reconcile(base, damage(remote), null, derive);
      expect(push).toBe(true);
      expect(ids(await openVault('ancien', vault.envelope, derive))).toEqual(ids(remote));
    }
  });

  it('renvoie un contenu abîmé dans Drive sous la même version', async () => {
    const content = { ...base.envelope.content, data: 'AAAA' };
    expect(await reconcile(base, { ...base.envelope, content }, null, derive)).toMatchObject({
      vault: base,
      push: true,
    });
  });

  it('envoie un nouveau mot de passe maître si Drive n’a pas bougé', async () => {
    const local = await rekey(base, 'nouveau');
    expect(await run(local, base)).toMatchObject({ vault: local, push: true });
  });

  it('demande le mot de passe changé ailleurs, puis l’adopte', async () => {
    const local = await edit(base, 'a');
    const remote = await rekey(await edit(base, 'b'), 'nouveau');
    await expect(run(local, remote)).rejects.toMatchObject({ code: 'other-password' });
    await expect(run(local, remote, 'faux')).rejects.toMatchObject({ code: 'wrong-password' });
    const { vault } = await run(local, remote, 'nouveau');
    expect(ids(await openVault('nouveau', vault.envelope, derive))).toEqual(['a', 'b']);
  });

  it('garde le mot de passe changé ici si Drive a seulement reçu des entrées', async () => {
    const local = await rekey(await edit(base, 'a'), 'nouveau');
    const { vault } = await run(local, await edit(base, 'b'), 'ancien');
    expect(ids(await openVault('nouveau', vault.envelope, derive))).toEqual(['a', 'b']);
  });

  it('envoie un mot de passe remplacé après un oubli, même si Drive a changé entre-temps', async () => {
    const local = await rekey(await edit(base, 'a'), 'nouveau');
    const { vault, push } = await run(local, await edit(base, 'b'));
    expect(push).toBe(true);
    expect(ids(await openVault('nouveau', vault.envelope, derive))).toEqual(['a', 'b']);
  });

  it('retient d’un côté ou de l’autre que la clé de secours est notée', async () => {
    const noted = await updateVault(base, markRecoveryNoted(base.content, '2026-12-31T10:00:00.000Z'));
    for (const [local, remote] of [
      [noted, await edit(base, 'a')],
      [await edit(base, 'a'), noted],
      [noted, await rekey(base, 'nouveau')],
    ]) {
      const { vault } = await run(local, remote, 'nouveau');
      expect(vault.content.recovery!.notedAt).toBe('2026-12-31T10:00:00.000Z');
    }
  });

  it('se met d’accord sur la clé de secours créée par deux appareils', async () => {
    const old = await updateVault(base, { ...base.content, recovery: null });
    const [a, b] = [
      await ensureRecovery('ancien', old, derive),
      await ensureRecovery('ancien', old, derive),
    ];
    expect(a.envelope.recovery).not.toEqual(b.envelope.recovery);
    const [first, second] = [await run(a, b), await run(b, a)];
    expect(first.vault.envelope.recovery).toEqual(second.vault.envelope.recovery);
    for (const { vault } of [first, second]) {
      await openWithRecoveryKey(a.content.recovery!.key, vault.envelope, derive);
      await openWithRecoveryKey(b.content.recovery!.key, vault.envelope, derive);
    }
  });

  it('répare dans Drive une clé de secours abîmée', async () => {
    for (const remote of [base, await edit(base, 'a')]) {
      const file = { ...remote.envelope, recovery: { iv: 'AAAA', data: 'AAAA' } };
      const { vault, push } = await reconcile(base, file, null, derive);
      expect(push).toBe(true);
      await openWithRecoveryKey(base.content.recovery!.key, vault.envelope, derive);
    }
  });

  it('réunit deux coffres créés séparément, avec le mot de passe de Drive', async () => {
    const local = await createVault('local', add(emptyContent, 'a'), derive);
    const remote = await createVault('drive', add(emptyContent, 'b'), derive);
    const result = await reconcile(local, remote.envelope, null, derive, 'drive');
    expect(ids(await openVault('drive', result.vault.envelope, derive))).toEqual(['a', 'b']);
    // Seule la clé de secours du coffre gardé ouvre le résultat.
    const { key } = remote.content.recovery!;
    expect(result.vault.content.recovery!.key).toBe(key);
    expect(ids(await openWithRecoveryKey(key, result.vault.envelope, derive))).toEqual(['a', 'b']);
  });
});
