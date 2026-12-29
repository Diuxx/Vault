import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'verrou' },
  {
    path: 'verrou',
    title: 'Vault verrouillé',
    loadComponent: () => import('./features/gate/gate-page.component').then((m) => m.GatePage),
  },
  {
    path: '',
    loadComponent: () => import('./layout/shell').then((m) => m.Shell),
    children: [
      {
        path: 'coffre',
        title: 'Mots de passe · Vault',
        loadComponent: () => import('./features/vault/vault-page.component').then((m) => m.VaultPage),
      },
      {
        path: 'generateur',
        title: 'Générateur · Vault',
        loadComponent: () =>
          import('./features/generator/generator-page.component').then((m) => m.GeneratorPage),
      },
      {
        path: 'sauvegarde',
        title: 'Sauvegarde · Vault',
        loadComponent: () => import('./features/backup/backup-page.component').then((m) => m.BackupPage),
      },
      {
        path: 'reglages',
        title: 'Réglages · Vault',
        loadComponent: () =>
          import('./features/settings/settings-page.component').then((m) => m.SettingsPage),
      },
    ],
  },
  { path: '**', redirectTo: 'verrou' },
];
