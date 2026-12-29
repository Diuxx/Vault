import { expect, it } from 'vitest';
import { checkNewPassword } from './master-password';

it('demande 12 caractères et deux saisies identiques', () => {
  expect(checkNewPassword('onze-signes', 'onze-signes')).toContain('12');
  expect(checkNewPassword('douze-signes', 'douze-signe')).toContain('différentes');
  expect(checkNewPassword('douze-signes', 'douze-signes')).toBe('');
});
