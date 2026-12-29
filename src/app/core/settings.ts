import { Injectable, signal } from '@angular/core';
import { defaultOptions, GeneratorOptions, lengthLimits } from '../domain/password-generator';

const storageKey = 'vault-settings';
export const lockDelays = [1, 5, 15] as const;
export const clipboardDelays = [15, 30, 60] as const;

export interface SettingsValue {
  readonly lockMinutes: number;
  readonly clipboardSeconds: number;
  readonly generator: GeneratorOptions;
}

const defaults: SettingsValue = { lockMinutes: 5, clipboardSeconds: 30, generator: defaultOptions };

/** Réglages de cet appareil. Ils sont stockés en clair : n'y mettre aucun secret. */
@Injectable({ providedIn: 'root' })
export class Settings {
  private readonly state = signal(readSettings());
  readonly value = this.state.asReadonly();

  change(changes: Partial<SettingsValue>) {
    this.state.update((value) => ({ ...value, ...changes }));
    try {
      localStorage.setItem(storageKey, JSON.stringify(this.state()));
    } catch (error) {
      console.warn('Réglages non enregistrés :', error);
    }
  }
}

function readSettings(): SettingsValue {
  try {
    return parseSettings(JSON.parse(localStorage.getItem(storageKey) ?? '{}'));
  } catch {
    return defaults;
  }
}

/** Remplace chaque valeur absente ou invalide par celle d'origine. */
export function parseSettings(stored: Record<string, any>): SettingsValue {
  const generator = stored['generator'] ?? {};
  const choice = (name: 'uppercase' | 'digits' | 'symbols') =>
    typeof generator[name] === 'boolean' ? generator[name] : defaultOptions[name];
  const { length } = generator;
  const validLength =
    Number.isInteger(length) && length >= lengthLimits.minimum && length <= lengthLimits.maximum;
  return {
    lockMinutes: lockDelays.find((delay) => delay === stored['lockMinutes']) ?? defaults.lockMinutes,
    clipboardSeconds:
      clipboardDelays.find((delay) => delay === stored['clipboardSeconds']) ?? defaults.clipboardSeconds,
    generator: {
      length: validLength ? length : defaultOptions.length,
      uppercase: choice('uppercase'),
      digits: choice('digits'),
      symbols: choice('symbols'),
    },
  };
}
