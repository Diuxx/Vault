/** Une entrée du coffre. Les autres champs arrivent avec l'écran des entrées. */
export interface VaultEntry {
  readonly id: string;
}

/** Ce que le coffre contient une fois déchiffré. */
export interface VaultContent {
  readonly entries: readonly VaultEntry[];
}

export const emptyContent: VaultContent = { entries: [] };

export function isVaultContent(value: unknown): value is VaultContent {
  if (typeof value !== 'object' || value === null) return false;
  const { entries } = value as { entries?: unknown };
  return Array.isArray(entries) && entries.every((entry) => typeof entry?.id === 'string');
}
