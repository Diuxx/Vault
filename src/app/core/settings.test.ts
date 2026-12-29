import { expect, it } from 'vitest';
import { defaultOptions } from '../domain/password-generator';
import { parseSettings } from './settings';

const defaults = { lockMinutes: 5, clipboardSeconds: 30, generator: defaultOptions };

it('garde les réglages valides', () => {
  const stored = {
    lockMinutes: 15,
    clipboardSeconds: 60,
    generator: { length: 12, uppercase: false, digits: true, symbols: false },
  };
  expect(parseSettings(stored)).toEqual(stored);
});

it('remplace les réglages absents ou invalides', () => {
  expect(parseSettings({})).toEqual(defaults);
  const invalid = { lockMinutes: 0, clipboardSeconds: '30', generator: { length: 4, digits: 'non' } };
  expect(parseSettings(invalid)).toEqual(defaults);
});
