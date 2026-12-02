import { api } from './client';

export interface TopicItem {
  id: number;
  chapterNumber: number;
  italianTitle: string;
  title: string;
  totalQuizzes: number;
  progress: number | null;
}

export interface TopicsOverview {
  topics: TopicItem[];
  totalChapters: number;
  answered: number;
  correctPercent: number;
  toReview: number;
}

export type LessonStatus = 'watched' | 'downloaded' | 'locked' | 'available';

export interface VideoLessonItem {
  id: number;
  lessonNumber: number;
  title: string;
  duration: string;
  durationSeconds: number;
  category: string;
  chapterTitle: string;
  language: string;
  status: LessonStatus;
  progressPercent: number;
  linkedQuestionsCount: number;
  videoUrl?: string | null;
  thumbnailUrl?: string | null;
}

export interface VideosOverview {
  lessons: VideoLessonItem[];
  totalCount: number;
  totalHoursLabel: string;
  categories: string[];
  featured: VideoLessonItem | null;
}

function unwrapArray(res: any): any[] {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.data)) return res.data;
  if (Array.isArray(res?.items)) return res.items;
  return [];
}

function toInt(val: unknown, fallback = 0): number {
  const num = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(num) ? Math.max(0, Math.round(num)) : fallback;
}

function formatDuration(secondsOrStr: unknown): { label: string; seconds: number } {
  if (typeof secondsOrStr === 'string' && secondsOrStr.includes(':')) {
    const parts = secondsOrStr.split(':').map((p) => Number(p));
    if (parts.length >= 2 && parts.every((n) => Number.isFinite(n))) {
      const secs = parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts[0] * 60 + parts[1];
      return { label: secondsOrStr, seconds: secs };
    }
  }
  const secs = toInt(secondsOrStr, 0);
  if (secs <= 0) return { label: '10:00', seconds: 600 };
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return { label: `${mins}:${String(rem).padStart(2, '0')}`, seconds: secs };
}

export async function fetchTopicsOverview(): Promise<TopicsOverview> {
  const [topicsRes, readinessRes, errorsRes] = await Promise.allSettled([
    api.get<any>('/api/v1/topics', { timeoutMs: 10000 }),
    api.get<any>('/api/v1/stats/readiness', { timeoutMs: 8000 }),
    api.get<any>('/api/v1/errors/review', { timeoutMs: 8000 }),
  ]);

  const rawTopics = topicsRes.status === 'fulfilled' ? unwrapArray(topicsRes.value) : [];
  const topics: TopicItem[] = rawTopics.map((t: any, idx: number) => {
    const answered = toInt(t?.answered_count ?? t?.completed_count ?? t?.progress_count, 0);
    const totalQuizzes = toInt(t?.questions_count ?? t?.total_questions ?? t?.quizzes_count ?? t?.total_quizzes, 0);
    let progress: number | null = null;
    if (typeof t?.progress_percentage === 'number') {
      progress = Math.max(0, Math.min(100, Math.round(t.progress_percentage)));
    } else if (typeof t?.progress === 'number') {
      progress = Math.max(0, Math.min(100, Math.round(t.progress)));
    } else if (answered > 0 && totalQuizzes > 0) {
      progress = Math.min(100, Math.round((answered / totalQuizzes) * 100));
    }

    return {
      id: toInt(t?.id, idx + 1),
      chapterNumber: toInt(t?.chapter_number ?? t?.order ?? t?.number, idx + 1),
      italianTitle:
        t?.title_it || t?.italian_title || t?.name_it || t?.title || t?.name || `Chapter ${idx + 1}`,
      title:
        t?.title_en || t?.title_bn || t?.translated_title || t?.title || t?.name || `Topic ${idx + 1}`,
      totalQuizzes,
      progress,
    };
  });

  const metaTotal =
    topicsRes.status === 'fulfilled' && typeof topicsRes.value?.meta?.total === 'number'
      ? topicsRes.value.meta.total
      : topics.length;

  let answered = 0;
  let correctPercent = 0;
  if (readinessRes.status === 'fulfilled') {
    const r = readinessRes.value?.data ?? readinessRes.value;
    answered = toInt(r?.total_answered ?? r?.answered_count ?? r?.questions_answered, 0);
    correctPercent = Math.max(
      0,
      Math.min(100, Math.round(Number(r?.accuracy ?? r?.correct_percentage ?? r?.percentage ?? 0) || 0)),
    );
  }

  let toReview = 0;
  if (errorsRes.status === 'fulfilled') {
    const errVal = errorsRes.value;
    const errList = unwrapArray(errVal);
    toReview = typeof errVal?.meta?.total === 'number' ? errVal.meta.total : errList.length;
  }

  return {
    topics,
    totalChapters: metaTotal || topics.length,
    answered,
    correctPercent,
    toReview,
  };
}

export async function fetchVideoLessons(): Promise<VideosOverview> {
  const res = await api.get<any>('/api/v1/videos', { timeoutMs: 10000 });
  const rawList = unwrapArray(res);

  const lessons: VideoLessonItem[] = rawList.map((v: any, idx: number) => {
    const dur = formatDuration(v?.duration_seconds ?? v?.duration ?? v?.length);
    const isLocked = Boolean(v?.is_locked || v?.locked || v?.requires_subscription);
    const isWatched = Boolean(v?.is_watched || v?.watched || v?.completed);
    const status: LessonStatus = isLocked ? 'locked' : isWatched ? 'watched' : 'available';

    const category =
      v?.category?.name || v?.category_name || v?.topic?.title || v?.category || 'General';

    return {
      id: toInt(v?.id, idx + 1),
      lessonNumber: toInt(v?.lesson_number ?? v?.order ?? v?.number, idx + 1),
      title: v?.title || v?.name || `Lesson ${idx + 1}`,
      duration: dur.label,
      durationSeconds: dur.seconds,
      category: String(category),
      chapterTitle: v?.chapter_title || v?.topic?.title || String(category),
      language: v?.language_label || (v?.language === 'bn' ? 'Bangla' : v?.language === 'it' ? 'Italian' : 'Bangla'),
      status,
      progressPercent: Math.max(0, Math.min(100, toInt(v?.progress_percentage ?? v?.progress, isWatched ? 100 : 0))),
      linkedQuestionsCount: toInt(v?.linked_questions_count ?? v?.questions_count, 0),
      videoUrl: v?.video_url || v?.stream_url || v?.url || null,
      thumbnailUrl: v?.thumbnail_url || v?.thumbnail || null,
    };
  });

  const totalCount = typeof res?.meta?.total === 'number' ? res.meta.total : lessons.length;
  const totalSecs = lessons.reduce((sum, item) => sum + item.durationSeconds, 0);
  const totalHours = Math.max(1, Math.round(totalSecs / 3600));
  const uniqueCats = Array.from(new Set(lessons.map((l) => l.category).filter(Boolean)));
  const featured =
    lessons.find((l) => l.progressPercent > 0 && l.progressPercent < 100) || lessons[0] || null;

  return {
    lessons,
    totalCount,
    totalHoursLabel: `${totalHours} h`,
    categories: ['All', ...uniqueCats.slice(0, 6)],
    featured,
  };
}
