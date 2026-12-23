import { PLATE_SIZES } from './plates';
import type { Settings } from './types';

export const DEFAULT_SETTINGS: Settings = {
  unit: 'kg',
  defaultRestSec: 90,
  sound: true,
  volume: 0.8,
  soundInSilentMode: false,
  vibration: true,
  keepScreenAwake: true,
  restNotifications: false,
  theme: 'system',
  weightStepKg: 2.5,
  restTimerForWarmups: true,
  rpeEntry: false,
  showPlates: true,
  barKg: 20,
  collarKg: 0,
  plates: [...PLATE_SIZES],
  noBarExercises: [],
  updatedAt: '1970-01-01T00:00:00.000Z',
};

export function withDefaults(stored: Partial<Settings> | undefined): Settings {
  return { ...DEFAULT_SETTINGS, ...stored };
}
