import { useCallback, useEffect, useState } from 'react';
import {
  QuizPreferences,
  defaultQuizPreferences,
  loadQuizPreferences,
  saveQuizPreferences,
} from '../storage/quizSettingsStorage';

export interface QuizPreferencesController {
  preferences: QuizPreferences;
  /** True once the stored values (or the defaults) are on screen. */
  hydrated: boolean;
  update: (patch: Partial<QuizPreferences>) => void;
  toggleTopic: (topicId: number) => void;
}

/**
 * Keeps the quiz preferences in state, restores them from AsyncStorage on mount
 * and writes every change back. Writes are skipped until the initial read lands,
 * so a slow device never overwrites saved choices with the defaults.
 */
export function useQuizPreferences(): QuizPreferencesController {
  const [preferences, setPreferences] = useState<QuizPreferences>(defaultQuizPreferences);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const stored = await loadQuizPreferences();
      if (!alive) return;
      setPreferences(stored);
      setHydrated(true);
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    void saveQuizPreferences(preferences);
  }, [preferences, hydrated]);

  const update = useCallback((patch: Partial<QuizPreferences>) => {
    setPreferences((prev) => ({ ...prev, ...patch }));
  }, []);

  const toggleTopic = useCallback((topicId: number) => {
    setPreferences((prev) => ({
      ...prev,
      topicIds: prev.topicIds.includes(topicId)
        ? prev.topicIds.filter((id) => id !== topicId)
        : [...prev.topicIds, topicId],
    }));
  }, []);

  return { preferences, hydrated, update, toggleTopic };
}
