export const SCHEMA_VERSION = 1;

export type Range = number | { min: number; max: number };
export type Count = number | { min: number; max: number };
export type Reps = number | { min: number; max: number } | number[];
export type SetType = 'warmup' | 'work' | 'attempt';
export type WeekKind = 'normal' | 'deload' | 'test';

export interface Exercise {
  name: string;
  description?: string;
  parts?: string[];
  perSide?: boolean;
  defaultRestSec?: Range;
}

export interface SetGroup {
  type?: SetType;
  count?: Count;
  reps: Reps;
  weightKg?: Range;
  restSec?: Range;
  optional?: boolean;
  note?: string;
}

export interface ExerciseEntry {
  id: string;
  exercise: string;
  note?: string;
  sets: SetGroup[];
}

export interface TrainingDay {
  id: string;
  label: string;
  note?: string;
  rest?: false;
  exercises: ExerciseEntry[];
}

export interface RestDay {
  id: string;
  rest: true;
  label?: string;
  note?: string;
}

export type Day = TrainingDay | RestDay;

export interface Week {
  id: string;
  label: string;
  kind?: WeekKind;
  note?: string;
  days: Day[];
}

/** A plan as stored: every nested id is present. */
export interface Plan {
  schemaVersion: typeof SCHEMA_VERSION;
  type: 'training-plan';
  id: string;
  name: string;
  description?: string;
  updatedAt: string;
  weekLengthDays?: number;
  defaults?: { restSec?: Range };
  exercises: Record<string, Exercise>;
  weeks: Week[];
}

export interface SetResult {
  type: SetType;
  optional?: boolean;
  extra?: boolean;
  /** Copied from the plan when the session starts; `restSec` is the rest resolved for the set. */
  planned?: { reps?: Reps; weightKg?: Range; restSec?: Range };
  reps?: number | number[];
  weightKg?: number;
  done: boolean;
  skipped?: boolean;
  outcome?: 'made' | 'missed';
  completedAt?: string;
  intervalSec?: number;
  rpe?: number;
  note?: string;
}

export interface EntryResult {
  exerciseId: string;
  name: string;
  skipped?: boolean;
  note?: string;
  sets: SetResult[];
}

export interface RunnerState {
  entryIndex: number;
  setIndex: number;
  restStartedAt?: number;
  restMinSec?: number;
  restMaxSec?: number;
}

export interface Session {
  id: string;
  dayId: string;
  weekLabel?: string;
  dayLabel?: string;
  date: string;
  status: 'in-progress' | 'completed' | 'skipped' | 'superseded';
  startedAt?: string;
  finishedAt?: string;
  note?: string;
  sessionRpe?: number;
  runner?: RunnerState;
  entries: EntryResult[];
  updatedAt: string;
}

export interface TrainingLog {
  schemaVersion: typeof SCHEMA_VERSION;
  type: 'training-log';
  id: string;
  name: string;
  planId: string;
  planName?: string;
  startDate: string;
  status: 'active' | 'completed' | 'abandoned';
  createdAt?: string;
  updatedAt: string;
  plan: Plan;
  schedule: { dayId: string; date: string }[];
  sessions: Session[];
  /** Sessions removed by delete, discard or unskip, so that sync merging cannot restore them. */
  deletedSessions?: { id: string; deletedAt: string }[];
}

export interface Settings {
  unit: 'kg';
  defaultRestSec: number;
  sound: boolean;
  volume: number;
  /** Beep even when the phone is silenced (iOS); may pause music. */
  soundInSilentMode: boolean;
  vibration: boolean;
  keepScreenAwake: boolean;
  /** PWA-7: a notification when a rest ends while the app is in the background. */
  restNotifications: boolean;
  theme: 'system' | 'light' | 'dark';
  weightStepKg: number;
  restTimerForWarmups: boolean;
  rpeEntry: boolean;
  /** Show which plates to load in the workout. */
  showPlates: boolean;
  barKg: number;
  /** One collar; 0 when they are not counted. */
  collarKg: number;
  plates: number[];
  /** Exercise keys (see `exerciseKey`) that are not done with a barbell, so no plates are shown. */
  noBarExercises: string[];
  updatedAt: string;
}
