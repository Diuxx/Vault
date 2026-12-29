import { expect, it } from 'vitest';
import { defaultOptions, generatePassword, strength } from './password-generator';

it('respecte la longueur et contient chaque type choisi, même au plus court', () => {
  for (let i = 0; i < 500; i++) {
    const password = generatePassword({ ...defaultOptions, length: 8 });
    expect(password).toHaveLength(8);
    for (const type of [/[a-z]/, /[A-Z]/, /[2-9]/, /[!#$%&*+\-=?@_]/]) expect(password).toMatch(type);
  }
});

it('n’utilise que les types choisis', () => {
  const options = { length: 48, uppercase: false, digits: false, symbols: false };
  expect(generatePassword(options)).toMatch(/^[a-z]{48}$/);
});

it('donne à chaque caractère une chance égale', () => {
  const options = { length: 48, uppercase: false, digits: false, symbols: false };
  const counts = new Map<string, number>();
  for (let i = 0; i < 2000; i++) {
    for (const one of generatePassword(options)) counts.set(one, (counts.get(one) ?? 0) + 1);
  }
  const expected = (2000 * 48) / 25;
  expect(counts.size).toBe(25);
  // Six écarts types : un hasard uniforme n'en sort pratiquement jamais.
  for (const count of counts.values()) {
    expect(Math.abs(count - expected)).toBeLessThan(6 * Math.sqrt(expected));
  }
});

it('estime l’entropie', () => {
  expect(strength(defaultOptions)).toBe(122);
});
