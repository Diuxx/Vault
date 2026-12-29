export const minimumLength = 12;

/** Renvoie ce qui ne va pas, ou une chaîne vide si le mot de passe est accepté. */
export function checkNewPassword(password: string, confirmation: string) {
  if ([...password].length < minimumLength) return `Il faut au moins ${minimumLength} caractères.`;
  if (password !== confirmation) return 'Les deux saisies sont différentes.';
  return '';
}
