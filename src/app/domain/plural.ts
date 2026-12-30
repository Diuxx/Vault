/** « 1 lien », « 2 liens ». */
export function plural(count: number, word: string) {
  return `${count} ${word}${count > 1 ? 's' : ''}`;
}
