import { Category } from '../../domain/vault-content';

/** Couleur du design system donnée à chaque catégorie. */
const tones: Record<Category, number> = { Perso: 1, Maison: 3, Argent: 2, Loisirs: 4, Travail: 5 };

export function toneClass(category: Category) {
  return `nz-tone-${tones[category]}`;
}
