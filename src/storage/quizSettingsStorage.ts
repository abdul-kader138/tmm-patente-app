import AsyncStorage from '@react-native-async-storage/async-storage';

/* -------------------------------------------------------------------------- */
/* Quiz preferences persisted on the device                                  */
/* -------------------------------------------------------------------------- */

export type QuizCategory = 'AM' | 'A1/A2' | 'B' | 'C/D';
export type AudioSpeed = '1.0x' | '1.25x' | '1.5x';

export const QUIZ_CATEGORIES: { code: QuizCategory; label: string }[] = [
  { code: 'AM', label: 'Moped' },
  { code: 'A1/A2', label: 'Motorbike' },
  { code: 'B', label: 'Car' },
  { code: 'C/D', label: 'Truck · Bus' },
];

export const AUDIO_SPEEDS: AudioSpeed[] = ['1.0x', '1.25x', '1.5x'];

export interface QuizPreferences {
  category: QuizCategory;
  questionsCount: number;
  timeLimit: number;
  shuffleQuestions: boolean;
  showAnswerInstantly: boolean;
  showTranslation: boolean;
  readAloud: boolean;
  audioSpeed: AudioSpeed;
  /** Empty means "every topic". */
  topicIds: number[];
}

export const QUIZ_PREFERENCES_KEY = 'tmm:quiz-preferences:v1';

/** Defaults mirror the design snapshot, so nothing moves on a first launch. */
export function defaultQuizPreferences(): QuizPreferences {
  return {
    category: 'B',
    questionsCount: 30,
    timeLimit: 20,
    shuffleQuestions: true,
    showAnswerInstantly: true,
    showTranslation: true,
    readAloud: false,
    audioSpeed: '1.0x',
    topicIds: [],
  };
}

const QUESTIONS_MIN = 10;
const QUESTIONS_MAX = 60;
const TIME_MIN = 10;
const TIME_MAX = 40;

/** Keeps stored numbers on the 5-step grid the steppers can reach. */
function clampStep(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  const snapped = Math.round(num / 5) * 5;
  return Math.min(max, Math.max(min, snapped));
}

function pickCategory(value: unknown): QuizCategory {
  const match = QUIZ_CATEGORIES.find((item) => item.code === value);
  return match ? match.code : 'B';
}

function pickAudioSpeed(value: unknown): AudioSpeed {
  const match = AUDIO_SPEEDS.find((speed) => speed === value);
  return match ?? '1.0x';
}

function pickBool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/** Repairs whatever came out of storage so the screen can trust it. */
export function normalizeQuizPreferences(raw: any): QuizPreferences {
  const defaults = defaultQuizPreferences();
  const topicIds = Array.isArray(raw?.topicIds)
    ? raw.topicIds
        .map((value: unknown) => Number(value))
        .filter((value: number) => Number.isFinite(value) && value > 0)
    : [];

  return {
    category: pickCategory(raw?.category),
    questionsCount: clampStep(raw?.questionsCount, QUESTIONS_MIN, QUESTIONS_MAX, defaults.questionsCount),
    timeLimit: clampStep(raw?.timeLimit, TIME_MIN, TIME_MAX, defaults.timeLimit),
    shuffleQuestions: pickBool(raw?.shuffleQuestions, defaults.shuffleQuestions),
    showAnswerInstantly: pickBool(raw?.showAnswerInstantly, defaults.showAnswerInstantly),
    showTranslation: pickBool(raw?.showTranslation, defaults.showTranslation),
    readAloud: pickBool(raw?.readAloud, defaults.readAloud),
    audioSpeed: pickAudioSpeed(raw?.audioSpeed),
    topicIds: Array.from(new Set<number>(topicIds)),
  };
}

export async function loadQuizPreferences(): Promise<QuizPreferences> {
  try {
    const stored = await AsyncStorage.getItem(QUIZ_PREFERENCES_KEY);
    if (!stored) return defaultQuizPreferences();
    return normalizeQuizPreferences(JSON.parse(stored));
  } catch {
    // Corrupt or unreadable storage: fall back to the design defaults.
    return defaultQuizPreferences();
  }
}

export async function saveQuizPreferences(preferences: QuizPreferences): Promise<void> {
  try {
    await AsyncStorage.setItem(QUIZ_PREFERENCES_KEY, JSON.stringify(preferences));
  } catch {
    // Best effort: a failed write must never block the settings screen.
  }
}
