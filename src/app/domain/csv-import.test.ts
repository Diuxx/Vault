import { describe, expect, it } from 'vitest';
import { CsvError, importEntries, readCsvExport } from './csv-import';
import { emptyContent } from './vault-content';

const now = '2026-12-29T10:00:00.000Z';
const read = (text: string, content = emptyContent) => readCsvExport(text, content);

describe('readCsvExport', () => {
  it.each([
    [
      'Chrome',
      'name,url,username,password,note\nForum,https://forum.example/login,camille,secret-1,À vélo',
    ],
    [
      'Safari',
      'Title,URL,Username,Password,Notes,OTPAuth\nForum,https://forum.example/login,camille,secret-1,À vélo,',
    ],
    [
      'Bitwarden',
      'folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\n,,login,Forum,À vélo,,0,"https://forum.example/login,https://autre.example",camille,secret-1,',
    ],
    [
      'KeePassXC',
      '"Group","Title","Username","Password","URL","Notes"\r\n"Racine","Forum","camille","secret-1","https://forum.example/login","À vélo"\r\n',
    ],
    [
      'un tableur français',
      '\uFEFFname;url;username;password;note\nForum;https://forum.example/login;camille;secret-1;À vélo',
    ],
  ])('lit un export de %s', (_tool, text) => {
    expect(read(text).drafts).toEqual([
      {
        title: 'Forum',
        login: 'camille',
        password: 'secret-1',
        site: 'https://forum.example/login',
        category: 'Perso',
        notes: 'À vélo',
        favorite: false,
      },
    ]);
  });

  it('nomme les entrées de Firefox d’après leur site', () => {
    const text =
      '"url","username","password","httpRealm"\n"https://www.forum.example","camille","secret-1",""';
    expect(read(text).drafts[0].title).toBe('forum.example');
  });

  it('garde intacts guillemets, séparateurs, espaces et sauts de ligne', () => {
    const text = 'name,username,password,note\nForum,camille," a""b,c ","ligne 1\nligne 2"';
    expect(read(text).drafts[0]).toMatchObject({ password: ' a"b,c ', notes: 'ligne 1\nligne 2' });
    expect(read('name,password\nForum,a"b').drafts[0].password).toBe('a"b');
  });

  it('compte ce qui n’est pas repris', () => {
    const text =
      'type,name,login_username,login_password,login_totp\nlogin,Forum,camille,secret-1,JBSW\nnote,Alarme,,,\n';
    expect(read(text)).toMatchObject({ withoutPassword: 1, oneTimeCodes: 1 });
    expect(read(text).drafts).toHaveLength(1);
  });

  it('écarte les doublons, mais garde deux mots de passe différents', () => {
    const text =
      'name,url,username,password\nForum,https://forum.example/a,camille,secret-1\nForum bis,https://www.forum.example/b,camille,secret-1\nForum,https://forum.example,camille,secret-2';
    const first = read(text);
    expect(first).toMatchObject({ duplicates: 1 });
    expect(first.drafts).toHaveLength(2);
    const content = importEntries(emptyContent, first.drafts, now);
    expect(content.entries).toHaveLength(2);
    expect(read(text, content)).toMatchObject({ drafts: [], duplicates: 3 });
  });

  it('refuse un fichier sans mots de passe ou incomplet', () => {
    expect(() => read('')).toThrow(CsvError);
    expect(() => read('date,montant\n1,2')).toThrow('Aucune colonne');
    expect(() => read('name,password\nForum,"abc')).toThrow('incomplet');
  });
});
