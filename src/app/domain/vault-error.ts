export type VaultErrorCode =
  | 'wrong-password'
  | 'wrong-recovery-key'
  | 'no-recovery-key'
  | 'damaged'
  | 'unsupported'
  | 'already-exists'
  | 'changed-elsewhere'
  | 'locked'
  | 'not-an-export'
  | 'other-password';

const messages: Record<VaultErrorCode, string> = {
  // Une clé protégée abîmée donne la même erreur qu'un mauvais mot de passe : rien ne les distingue.
  'wrong-password': 'Mot de passe maître incorrect.',
  'wrong-recovery-key': 'Clé de secours incorrecte. Vérifie chaque caractère.',
  'no-recovery-key':
    'Ce coffre n’a pas encore de clé de secours. Elle est créée quand on l’ouvre avec le mot de passe maître.',
  damaged: 'Le fichier du coffre est abîmé ou a été modifié. Il n’a pas été ouvert.',
  unsupported: 'Ce coffre vient d’une version plus récente de Vault. Recharge l’application.',
  'already-exists': 'Un coffre existe déjà sur cet appareil. Recharge la page pour l’ouvrir.',
  'changed-elsewhere': 'Le coffre a changé dans un autre onglet. Verrouille-le puis rouvre-le.',
  'other-password': 'Le coffre de Google Drive s’ouvre avec un autre mot de passe maître.',
  'not-an-export': 'Ce fichier n’est pas un export de Vault.',
  locked: 'Le coffre est verrouillé. Rien n’a été modifié.',
};

export class VaultError extends Error {
  constructor(readonly code: VaultErrorCode) {
    super(messages[code]);
    this.name = 'VaultError';
  }
}

/** Message à afficher. Une erreur imprévue garde son détail dans la console. */
export function describeError(error: unknown) {
  if (error instanceof VaultError) return error.message;
  console.error(error);
  return 'L’opération a échoué. Rien n’a été modifié.';
}
