import { describe, expect, it } from 'vitest';
import { menu } from './app.menu';
import { routes } from './app.routes';

const shell = routes.find((route) => route.path === '' && route.children);
const pages = shell?.children ?? [];

describe('routes', () => {
  it('mène chaque entrée du menu vers une page', () => {
    const paths = pages.map((page) => '/' + page.path);
    for (const item of menu) expect(paths).toContain(item.path);
  });

  it('donne un titre à chaque page', () => {
    for (const page of pages) expect(page.title).toBeTruthy();
  });

  it('renvoie la racine et une adresse inconnue vers le verrou', () => {
    expect(routes[0]).toMatchObject({ path: '', pathMatch: 'full', redirectTo: 'verrou' });
    expect(routes.at(-1)).toMatchObject({ path: '**', redirectTo: 'verrou' });
  });
});
