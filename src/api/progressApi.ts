import { api } from './client';

export type ProgressPeriod = 'week' | 'month';

export interface ProgressActivityDay {
  label: string;
  count: number;
}

export interface ProgressTopicMastery {
  name: string;
  percent: number;
}

export interface ProgressBadge {
  id: string;
  name: string;
  icon: string;
  unlocked: boolean;
}

export interface ProgressOverview {
  readinessPercent: number | null;
  questionsTotal: number | null;
  dailyAverage: number | null;
  activity: ProgressActivityDay[] | null;
  topics: ProgressTopicMastery[] | null;
  topicCount: number | null;
  badges: ProgressBadge[] | null;
  badgesEarned: number | null;
  badgesTotal: number | null;
  /** True when no block loaded, so the screen keeps its design snapshot. */
  pending: boolean;
}

const ACTIVITY_KEYS = ['daily_activity', 'activity', 'weekly_activity', 'chart', 'history', 'days'];
const ACTIVITY_LABEL_KEYS = ['day', 'label', 'weekday', 'date', 'name'];
const ACTIVITY_COUNT_KEYS = ['count', 'questions', 'answered', 'total', 'value'];
const WEEKDAY_LETTER: Record<string, string> = {
  sun: 'S',
  mon: 'M',
  tue: 'T',
  wed: 'W',
  thu: 'T',
  fri: 'F',
  sat: 'S',
};
const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function unwrapPayload(res: any): any {
  if (res && typeof res === 'object' && 'data' in res && !Array.isArray(res)) {
    return res.data ?? res;
  }
  return res;
}

function unwrapArray(res: any): any[] {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.data)) return res.data;
  if (Array.isArray(res?.items)) return res.items;
  return [];
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(num) ? num : null;
}

function toInt(value: unknown): number | null {
  const num = toNumber(value);
  return num === null ? null : Math.max(0, Math.round(num));
}

function clampPercent(value: unknown): number | null {
  const num = toNumber(value);
  if (num === null) return null;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function firstNumber(source: any, keys: string[]): number | null {
  if (!source || typeof source !== 'object') return null;
  for (const key of keys) {
    const value = toInt(source[key]);
    if (value !== null) return value;
  }
  return null;
}

function dayLabel(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length === 0) return '·';
  const trimmed = value.trim();
  const direct = WEEKDAY_LETTER[trimmed.slice(0, 3).toLowerCase()];
  if (direct) return direct;

  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) {
    const name = WEEKDAY_NAMES[new Date(parsed).getDay()];
    return WEEKDAY_LETTER[name.toLowerCase()] ?? name.slice(0, 1);
  }
  return trimmed.slice(0, 1).toUpperCase();
}

function parseActivity(source: any): ProgressActivityDay[] | null {
  if (!source) return null;

  let list: any[] | null = Array.isArray(source) ? source : null;
  if (!list) {
    for (const key of ACTIVITY_KEYS) {
      if (Array.isArray(source[key])) {
        list = source[key];
        break;
      }
    }
  }
  if (!list || list.length === 0) return null;

  const days: ProgressActivityDay[] = [];
  list.forEach((item) => {
    if (item === null || item === undefined) return;
    if (typeof item === 'number') {
      days.push({ label: '', count: Math.max(0, Math.round(item)) });
      return;
    }
    if (typeof item !== 'object') return;

    let count: number | null = null;
    for (const key of ACTIVITY_COUNT_KEYS) {
      count = toInt((item as any)[key]);
      if (count !== null) break;
    }
    if (count === null) return;

    let rawLabel: unknown = null;
    for (const key of ACTIVITY_LABEL_KEYS) {
      if ((item as any)[key] !== undefined && (item as any)[key] !== null) {
        rawLabel = (item as any)[key];
        break;
      }
    }
    days.push({ label: dayLabel(rawLabel), count });
  });

  return days.length > 0 ? days : null;
}

function parseBadges(res: any): {
  badges: ProgressBadge[] | null;
  earned: number | null;
  total: number | null;
} {
  const source = unwrapPayload(res);
  const list = Array.isArray(source?.badges)
    ? source.badges
    : Array.isArray(res?.badges)
      ? res.badges
      : unwrapArray(source);

  const badges: ProgressBadge[] | null =
    list.length > 0
      ? list.map((raw: any, index: number) => ({
          id: String(raw?.id ?? raw?.key ?? index + 1),
          name: String(raw?.name ?? raw?.title ?? `Badge ${index + 1}`),
          icon: String(raw?.icon ?? 'ribbon'),
          unlocked: Boolean(raw?.unlocked ?? raw?.earned ?? raw?.is_unlocked),
        }))
      : null;

  return {
    badges,
    earned: firstNumber(source, ['earned_count', 'unlocked_count']) ?? firstNumber(res, ['earned_count']),
    total: firstNumber(source, ['total_badges', 'badges_total']) ?? firstNumber(res, ['total_badges']),
  };
}

function parseTopics(res: any): { topics: ProgressTopicMastery[] | null; total: number | null } {
  const rawTopics = unwrapArray(res);
  const metaTotal = toInt(res?.meta?.total) ?? toInt(res?.total);
  const total = metaTotal ?? (rawTopics.length > 0 ? rawTopics.length : null);

  const topics = rawTopics
    .map((topic: any, index: number) => {
      const answered = toInt(topic?.answered_count ?? topic?.completed_count) ?? 0;
      const questions = toInt(topic?.questions_count ?? topic?.total_questions) ?? 0;
      const percent =
        clampPercent(topic?.progress_percentage ?? topic?.progress_percent ?? topic?.progress) ??
        (questions > 0 ? Math.min(100, Math.round((answered / questions) * 100)) : null);
      if (percent === null) return null;

      const name =
        topic?.title_en ||
        topic?.title_bn ||
        topic?.translated_title ||
        topic?.title_it ||
        topic?.italian_title ||
        topic?.title ||
        topic?.name ||
        `Topic ${index + 1}`;

      return { name: String(name), percent } as ProgressTopicMastery;
    })
    .filter((topic): topic is ProgressTopicMastery => topic !== null);

  return { topics: topics.length > 0 ? topics : null, total };
}

/**
 * Progress dashboard. Every block degrades to `null` (screen keeps its design
 * snapshot) instead of throwing, because the backend may not expose it yet.
 */
export async function fetchProgressOverview(period: ProgressPeriod = 'week'): Promise<ProgressOverview> {
  const periodQuestionKeys =
    period === 'month'
      ? ['questions_this_month', 'questions_month', 'monthly_questions', 'answered_this_month']
      : ['questions_this_week', 'questions_week', 'weekly_questions', 'answered_this_week'];

  const [readinessRes, activityRes, topicsRes, badgesRes] = await Promise.allSettled([
    api.get<any>('/api/v1/stats/readiness', { timeoutMs: 8000 }),
    api.get<any>(`/api/v1/stats/activity?period=${period}`, { timeoutMs: 8000 }),
    api.get<any>('/api/v1/topics?per_page=30', { timeoutMs: 8000 }),
    api.get<any>('/api/v1/stats/badges', { timeoutMs: 8000 }),
  ]);

  const readinessSource = readinessRes.status === 'fulfilled' ? unwrapPayload(readinessRes.value) : null;

  const readinessPercent = clampPercent(
    readinessSource?.percentage ??
      readinessSource?.readiness ??
      readinessSource?.overall_percentage ??
      readinessSource?.score,
  );

  const questionsTotal = firstNumber(readinessSource, periodQuestionKeys);
  const dailyAverage =
    firstNumber(readinessSource, ['daily_average', 'average_per_day', 'avg_per_day']) ??
    (questionsTotal !== null
      ? Math.round(questionsTotal / (period === 'month' ? 30 : 7))
      : null);

  const activity =
    (activityRes.status === 'fulfilled' ? parseActivity(activityRes.value) : null) ??
    parseActivity(readinessSource);

  const topicsPayload = topicsRes.status === 'fulfilled' ? parseTopics(topicsRes.value) : { topics: null, total: null };
  const topicCount =
    topicsPayload.total ?? firstNumber(readinessSource, ['topics_total', 'total_topics']);

  const badgesPayload = badgesRes.status === 'fulfilled' ? parseBadges(badgesRes.value) : { badges: null, earned: null, total: null };

  return {
    readinessPercent,
    questionsTotal,
    dailyAverage,
    activity,
    topics: topicsPayload.topics,
    topicCount,
    badges: badgesPayload.badges,
    badgesEarned: badgesPayload.earned,
    badgesTotal: badgesPayload.total,
    pending:
      readinessPercent === null &&
      questionsTotal === null &&
      activity === null &&
      topicsPayload.topics === null &&
      badgesPayload.badges === null,
  };
}

/** Lightweight readiness probe for the profile dashboard (`GET /api/v1/stats/readiness`). */
export async function fetchReadinessPercent(timeoutMs = 8000): Promise<number | null> {
  const res = await api.get<any>('/api/v1/stats/readiness', { timeoutMs });
  const source = unwrapPayload(res);
  return clampPercent(
    source?.percentage ??
      source?.readiness ??
      source?.overall_percentage ??
      source?.score,
  );
}
