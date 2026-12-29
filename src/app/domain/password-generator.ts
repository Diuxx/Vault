export interface GeneratorOptions {
  readonly length: number;
  readonly uppercase: boolean;
  readonly digits: boolean;
  readonly symbols: boolean;
}

export const lengthLimits = { minimum: 8, maximum: 48 };
export const defaultOptions: GeneratorOptions = {
  length: 20,
  uppercase: true,
  digits: true,
  symbols: true,
};

/** Alphabets choisis, sans les caractères faciles à confondre : l, I, O, 0 et 1. */
function alphabets(options: GeneratorOptions) {
  return [
    'abcdefghijkmnopqrstuvwxyz',
    options.uppercase ? 'ABCDEFGHJKLMNPQRSTUVWXYZ' : '',
    options.digits ? '23456789' : '',
    options.symbols ? '!#$%&*+-=?@_' : '',
  ].filter(Boolean);
}

/** Tire un mot de passe qui contient au moins un caractère de chaque alphabet choisi. */
export function generatePassword(options: GeneratorOptions) {
  const required = alphabets(options);
  const alphabet = required.join('');
  // Recommencer en entier garde le hasard uniforme ; imposer une place à un caractère le fausserait.
  for (;;) {
    const password = Array.from({ length: options.length }, () => pick(alphabet)).join('');
    if (required.every((characters) => [...password].some((one) => characters.includes(one)))) {
      return password;
    }
  }
}

/** Entropie approchée, en bits. */
export function strength(options: GeneratorOptions) {
  return Math.floor(options.length * Math.log2(alphabets(options).join('').length));
}

function pick(alphabet: string) {
  // Un simple modulo favoriserait les premiers caractères : on rejette les tirages en trop.
  const limit = 256 - (256 % alphabet.length);
  const byte = new Uint8Array(1);
  do crypto.getRandomValues(byte);
  while (byte[0] >= limit);
  return alphabet[byte[0] % alphabet.length];
}
