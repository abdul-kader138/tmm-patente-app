import { api } from './client';
import { ApiQuizQuestion, normalizeQuestion } from './quizApi';

/* -------------------------------------------------------------------------- */
/* Quiz settings: topics, ministerial rules and the custom sheet endpoint     */
/* -------------------------------------------------------------------------- */

export interface QuizTopicOption {
  id: number;
  title: string;
  italianTitle: string;
  questionCount: number;
}

export interface QuizRules {
  questionsCount: number;
  timeLimitMinutes: number;
  maxErrors: number;
  category: string | null;
}

export interface QuizSetupOverview {
  topics: QuizTopicOption[];
  /** null when the backend does not publish ministerial rules yet. */
  rules: QuizRules | null;
  /** True when no topic came back, so the screen should keep its design copy. */
  pending: boolean;
}

export interface CustomQuizRequest {
  category: string;
  topicIds: number[];
  questionsCount: number;
  timeLimitMinutes: number;
  shuffle: boolean;
}

export interface CustomQuizSession {
  id: number;
  topicId: number | null;
  durationSeconds: number;
  questions: ApiQuizQuestion[];
}

function unwrapArray(res: any): any[] {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.data)) return res.data;
  if (Array.isArray(res?.questions)) return res.questions;
  if (Array.isArray(res?.data?.questions)) return res.data.questions;
  if (Array.isArray(res?.items)) return res.items;
  return [];
}

function toInt(value: unknown, fallback = 0): number {
  const num = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(num) ? Math.max(0, Math.round(num)) : fallback;
}

function pickText(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

function normalizeRules(res: any): QuizRules | null {
  const data = res?.data ?? res;
  const questionsCount = toInt(
    data?.questions_count ?? data?.total_questions ?? data?.question_count ?? data?.questions,
    0,
  );
  const timeLimitMinutes = toInt(
    data?.time_limit_minutes ?? data?.duration_minutes ?? data?.time_minutes ?? data?.time_limit,
    0,
  );
  const maxErrors = toInt(
    data?.max_errors ?? data?.allowed_errors ?? data?.error_limit,
    0,
  );

  if (questionsCount <= 0 && timeLimitMinutes <= 0 && maxErrors <= 0) return null;

  return {
    questionsCount,
    timeLimitMinutes,
    maxErrors,
    category: pickText(data?.category, data?.licence_category, data?.patente) || null,
  };
}

/**
 * Topics and ministerial rules for the settings screen. Topics are the hard
 * requirement (they drive the whole screen), rules are best effort so a missing
 * rules endpoint never blanks the topic list.
 */
export async function fetchQuizSetup(): Promise<QuizSetupOverview> {
  const [topicsRes, rulesRes] = await Promise.allSettled([
    api.get<any>('/api/v1/topics?per_page=100', { timeoutMs: 10000 }),
    api.get<any>('/api/v1/exams/settings', { timeoutMs: 8000 }),
  ]);

  if (topicsRes.status === 'rejected') throw topicsRes.reason;

  const topics: QuizTopicOption[] = unwrapArray(topicsRes.value).map((topic: any, idx: number) => ({
    id: toInt(topic?.id, idx + 1),
    title: pickText(topic?.title_en, topic?.title, topic?.name, `Topic ${idx + 1}`),
    italianTitle: pickText(topic?.title_it, topic?.italian_title, topic?.title, topic?.name),
    questionCount: toInt(
      topic?.questions_count ?? topic?.total_questions ?? topic?.quizzes_count,
      0,
    ),
  }));

  const rules = rulesRes.status === 'fulfilled' ? normalizeRules(rulesRes.value) : null;

  return { topics, rules, pending: topics.length === 0 };
}

/**
 * Creates a custom sheet. The endpoint is not published yet, so callers catch
 * `isMissingEndpointError()` and start a practice set from the same settings.
 */
export async function startCustomQuiz(
  request: CustomQuizRequest,
  preferredLang = 'en',
): Promise<CustomQuizSession> {
  const res = await api.post<any>(
    '/api/v1/topics/custom-quiz',
    {
      category: request.category,
      topic_ids: request.topicIds,
      questions_count: request.questionsCount,
      time_limit_minutes: request.timeLimitMinutes,
      shuffle: request.shuffle,
    },
    { timeoutMs: 15000 },
  );

  const data = res?.data ?? res;
  const rawQuestions = unwrapArray(data);

  return {
    id: toInt(data?.id ?? data?.quiz_id ?? data?.deck_id ?? data?.session_id, 0),
    topicId: toInt(data?.topic_id ?? rawQuestions[0]?.topic_id ?? rawQuestions[0]?.topic?.id, 0) || null,
    durationSeconds: toInt(
      data?.duration_seconds ?? data?.time_limit_seconds,
      request.timeLimitMinutes * 60,
    ),
    questions: rawQuestions.map((question, idx) => normalizeQuestion(question, idx, preferredLang)),
  };
}
