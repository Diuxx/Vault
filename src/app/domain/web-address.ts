const scheme = /^[a-z][a-z\d+.-]*:\/\//i;

/** Nom de domaine d'une adresse, sans « www. ». Vide si l'adresse n'est pas lisible. */
export function hostOf(site: string) {
  // On saisit souvent une adresse sans « https:// ».
  const address = scheme.test(site) ? site : `https://${site}`;
  return URL.canParse(address) ? new URL(address).hostname.replace(/^www\./, '') : '';
}

/** Adresse web complète, ou une chaîne vide si le texte n'en est pas une. */
export function readWebAddress(text: string) {
  const typed = text.trim();
  const complete = scheme.test(typed);
  const url = URL.parse(complete ? typed : `https://${typed}`);
  if (!url || !['http:', 'https:'].includes(url.protocol)) return '';
  // Sans « https:// », « mailto:a@b.fr » ou un simple mot passeraient pour une adresse.
  if (!complete && (url.username || !url.hostname.includes('.'))) return '';
  return url.href;
}
