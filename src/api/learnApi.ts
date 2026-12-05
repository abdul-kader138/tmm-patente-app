import { api, BASE_API_URL } from './client';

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

function resolveVideoUrl(v: any): string | null {
  const raw =
    v?.video_url ||
    v?.stream_url ||
    v?.embed_url ||
    v?.youtube_url ||
    v?.file_url ||
    v?.url ||
    null;
  if (typeof raw === 'string' && raw.trim()) {
    const trimmed = raw.trim();
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
    if (trimmed.startsWith('/')) return `${BASE_API_URL}${trimmed}`;
    return trimmed;
  }
  if (typeof v?.youtube_id === 'string' && v.youtube_id.trim()) {
    return `https://www.youtube.com/watch?v=${v.youtube_id.trim()}`;
  }
  return null;
}

/** Turns "/storage/x.jpg" (or a bare path) into a URL the <Image> component can load. */
function absoluteImageUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed) || /^data:image\//i.test(trimmed)) return trimmed;
  return BASE_API_URL + '/' + trimmed.replace(/^\/+/, '');
}

function resolveThumbnailUrl(v: any, videoUrl: string | null): string | null {
  const raw =
    v?.thumbnail_url ||
    v?.thumbnail ||
    v?.poster_url ||
    v?.road_sign?.image_url ||
    v?.sign?.image_url ||
    null;
  if (typeof raw === 'string' && raw.trim()) {
    const trimmed = raw.trim();
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
    if (trimmed.startsWith('/')) return `${BASE_API_URL}${trimmed}`;
    return trimmed;
  }
  if (videoUrl) {
    const ytMatch = videoUrl.match(
      /(?:youtube\.com\/(?:watch\?.*v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/,
    );
    if (ytMatch) {
      return `https://img.youtube.com/vi/${ytMatch[1]}/hqdefault.jpg`;
    }
  }
  return null;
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

    const resolvedVideoUrl = resolveVideoUrl(v);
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
      videoUrl: resolvedVideoUrl,
      thumbnailUrl: resolveThumbnailUrl(v, resolvedVideoUrl),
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

/* -------------------------------------------------------------------------- */
/*  Chapter Detail                                                            */
/* -------------------------------------------------------------------------- */

export interface ChapterSubtopic {
  id: number;
  italianTitle: string;
  englishTitle: string;
  completed: number;
  total: number;
  errors: number;
}

export interface ChapterDetailData {
  stats: { correct: number; errors: number; unanswered: number; total: number };
  subtopics: ChapterSubtopic[];
}

export async function fetchChapterDetail(topicId: number): Promise<ChapterDetailData> {
  const [questionsRes, progressRes] = await Promise.allSettled([
    api.get<any>(`/api/v1/topics/${topicId}/questions`, { timeoutMs: 10000 }),
    api.get<any>(`/api/v1/decks/${topicId}/progress`, { timeoutMs: 8000 }),
  ]);

  const rawQuestions =
    questionsRes.status === 'fulfilled' ? unwrapArray(questionsRes.value) : [];

  const prog =
    progressRes.status === 'fulfilled'
      ? progressRes.value?.data ?? progressRes.value
      : null;

  const rawSubtopics: any[] = Array.isArray(prog?.subtopics)
    ? prog.subtopics
    : Array.isArray(questionsRes.status === 'fulfilled' ? questionsRes.value?.subtopics : null)
      ? (questionsRes as PromiseFulfilledResult<any>).value.subtopics
      : [];

  let subtopics: ChapterSubtopic[] = [];
  if (rawSubtopics.length > 0) {
    subtopics = rawSubtopics.map((s: any, idx: number) => ({
      id: toInt(s?.id, idx + 1),
      italianTitle: s?.title_it || s?.italian_title || s?.title || s?.name || `Section ${idx + 1}`,
      englishTitle: s?.title_en || s?.english_title || s?.translated_title || s?.title || s?.name || `Part ${idx + 1}`,
      completed: toInt(s?.completed ?? s?.answered, 0),
      total: Math.max(1, toInt(s?.total ?? s?.questions_count, 1)),
      errors: toInt(s?.errors ?? s?.wrong_count, 0),
    }));
  } else if (rawQuestions.length > 0) {
    // Group flat questions by subtopic/lesson/chunk of 15 if backend doesn't return explicit subtopics
    const map = new Map<string, { id: number; it: string; en: string; total: number; completed: number; errors: number }>();
    rawQuestions.forEach((q: any, idx: number) => {
      const key = String(q?.subtopic_id || q?.subtopic?.id || Math.floor(idx / 15) + 1);
      const itTitle =
        q?.subtopic?.title_it ||
        q?.subtopic_title ||
        q?.category_title ||
        `Argomenti ${Number(key) || idx + 1}`;
      const enTitle =
        q?.subtopic?.title_en ||
        q?.subtopic_name ||
        `Questions ${Math.floor(idx / 15) * 15 + 1}–${Math.floor(idx / 15) * 15 + 15}`;
      const entry = map.get(key) || {
        id: toInt(q?.subtopic_id || q?.subtopic?.id, map.size + 1),
        it: itTitle,
        en: enTitle,
        total: 0,
        completed: 0,
        errors: 0,
      };
      entry.total += 1;
      if (q?.is_answered || q?.user_answer !== undefined && q?.user_answer !== null) {
        entry.completed += 1;
        if (q?.is_correct === false) entry.errors += 1;
      }
      map.set(key, entry);
    });
    subtopics = Array.from(map.values()).map((e) => ({
      id: e.id,
      italianTitle: e.it,
      englishTitle: e.en,
      completed: e.completed,
      total: e.total,
      errors: e.errors,
    }));
  }

  const totalFromSubtopics = subtopics.reduce((acc, s) => acc + s.total, 0);
  const completedFromSubtopics = subtopics.reduce((acc, s) => acc + s.completed, 0);
  const errorsFromSubtopics = subtopics.reduce((acc, s) => acc + s.errors, 0);

  const total = toInt(prog?.total ?? prog?.total_questions, totalFromSubtopics || rawQuestions.length);
  const errors = toInt(prog?.errors ?? prog?.wrong_count, errorsFromSubtopics);
  const correct = toInt(
    prog?.correct ?? prog?.correct_count,
    Math.max(0, completedFromSubtopics - errors),
  );
  const unanswered = Math.max(0, total - correct - errors);

  return {
    stats: { correct, errors, unanswered, total },
    subtopics,
  };
}

/* -------------------------------------------------------------------------- */
/*  Video Detail                                                              */
/* -------------------------------------------------------------------------- */

export interface VideoChapterTimestamp {
  time: string;
  title: string;
  passed: boolean;
  active: boolean;
}

export interface VideoLessonDetail {
  id: number;
  title: string;
  duration: string;
  durationSeconds: number;
  language: string;
  instructorName: string;
  instructorRole: string;
  videoUrl: string | null;
  thumbnailUrl: string | null;
  linkedQuestionsCount: number;
  topicId?: number;
  chapters: VideoChapterTimestamp[];
  notes: string;
  transcript: string;
}

export async function fetchVideoDetail(videoId: number): Promise<VideoLessonDetail> {
  const res = await api.get<any>(`/api/v1/videos/${videoId}`, { timeoutMs: 10000 });
  const v = res?.data ?? res;
  const dur = formatDuration(v?.duration_seconds ?? v?.duration ?? v?.length);
  const rawChapters: any[] = Array.isArray(v?.chapters) ? v.chapters : [];
  const resolvedVideoUrl = resolveVideoUrl(v);

  return {
    id: toInt(v?.id, videoId),
    title: v?.title || v?.name || `Lesson ${videoId}`,
    duration: dur.label,
    durationSeconds: dur.seconds,
    language: v?.language_label || (v?.language === 'bn' ? 'Bangla' : v?.language === 'it' ? 'Italian' : 'Bangla'),
    instructorName: v?.instructor?.name || v?.instructor_name || 'TMM Instructor',
    instructorRole: v?.instructor?.role || v?.instructor_role || 'Patente B Instructor',
    videoUrl: resolvedVideoUrl,
    thumbnailUrl: resolveThumbnailUrl(v, resolvedVideoUrl),
    linkedQuestionsCount: toInt(v?.linked_questions_count ?? v?.questions_count, 0),
    topicId: v?.topic_id ?? v?.topic?.id,
    chapters: rawChapters.map((c: any, i: number) => ({
      time: c?.time || c?.timestamp || '00:00',
      title: c?.title || c?.label || `Part ${i + 1}`,
      passed: Boolean(c?.passed),
      active: i === 0,
    })),
    notes: typeof v?.notes === 'string' ? v.notes : typeof v?.description === 'string' ? v.description : '',
    transcript: typeof v?.transcript === 'string' ? v.transcript : '',
  };
}

/* -------------------------------------------------------------------------- */
/*  Road Signs                                                                */
/* -------------------------------------------------------------------------- */

export interface RoadSignApiItem {
  id: number;
  name: string;
  category: string;
  masteryPercent: number;
  imageUrl: string | null;
}

export interface RoadSignsOverview {
  signs: RoadSignApiItem[];
  categories: string[];
  totalCount: number;
}

export async function fetchRoadSigns(): Promise<RoadSignsOverview> {
  const res = await api.get<any>('/api/v1/signs?per_page=100', { timeoutMs: 10000 });
  const raw = unwrapArray(res);
  const signs: RoadSignApiItem[] = raw.map((s: any, idx: number) => ({
    id: toInt(s?.id, idx + 1),
    name: s?.name || s?.title_en || s?.title_it || s?.title || `Sign ${idx + 1}`,
    category: s?.category?.name || s?.category_name || s?.category || 'General',
    masteryPercent: Math.max(0, Math.min(100, toInt(s?.mastery_percentage ?? s?.mastery ?? s?.progress, 0))),
    imageUrl: s?.image_url || s?.image || s?.icon_url || null,
  }));
  const uniqueCats = Array.from(new Set(signs.map((s) => s.category).filter(Boolean)));
  const totalCount = typeof res?.meta?.total === 'number' ? res.meta.total : signs.length;
  return {
    signs,
    categories: ['All', ...uniqueCats.slice(0, 6)],
    totalCount,
  };
}

/* -------------------------------------------------------------------------- */
/*  Dictionary                                                                */
/* -------------------------------------------------------------------------- */

export type DictionaryThumbType =
  | 'car'
  | 'parking'
  | 'carriageway'
  | 'level-crossing'
  | 'always-false'
  | 'always-true';

export interface DictionaryWordItem {
  id: number;
  wordItalian: string;
  wordEnglish: string;
  totalQuizzes: number;
  trueCount: number;
  falseCount: number;
  thumbnailType: DictionaryThumbType;
  imageUrl?: string | null;
  isAlwaysTrue?: boolean;
  isAlwaysFalse?: boolean;
}

export async function fetchDictionaryTerms(preferredLang = 'en'): Promise<{
  words: DictionaryWordItem[];
  totalCount: number;
}> {
  const res = await api.get<any>('/api/v1/dictionary?per_page=100', { timeoutMs: 10000 });
  const raw = unwrapArray(res);
  const words: DictionaryWordItem[] = raw.map((w: any, idx: number) => {
    const isAlwaysTrue = Boolean(w?.is_always_true || w?.always_true);
    const isAlwaysFalse = Boolean(w?.is_always_false || w?.always_false);
    const fallbackTypes: DictionaryThumbType[] = ['car', 'parking', 'carriageway', 'level-crossing'];
    const thumbnailType: DictionaryThumbType = isAlwaysTrue
      ? 'always-true'
      : isAlwaysFalse
        ? 'always-false'
        : fallbackTypes[idx % fallbackTypes.length];

    const trueCount = toInt(w?.true_count ?? w?.vero_count, 0);
    const falseCount = toInt(w?.false_count ?? w?.falso_count, 0);
    const totalQuizzes = toInt(w?.total_quizzes ?? w?.questions_count, trueCount + falseCount);

    const translations: any[] = Array.isArray(w?.translations) ? w.translations : [];
    const findLang = (code: string) =>
      translations.find((t) => t?.lang_code === code)?.body;

    const italianText =
      w?.headword ||
      w?.word_it ||
      w?.term_it ||
      findLang('it') ||
      w?.body ||
      w?.word ||
      w?.title ||
      '';

    const translatedText =
      findLang(preferredLang) ||
      findLang('bn') ||
      findLang('en') ||
      w?.translation_en ||
      w?.meaning_en ||
      w?.translation_bn ||
      w?.definition ||
      w?.english ||
      '';

    return {
      id: toInt(w?.id, idx + 1),
      wordItalian: String(italianText).toUpperCase(),
      wordEnglish: String(translatedText),
      totalQuizzes,
      trueCount,
      falseCount,
      thumbnailType,
      imageUrl: absoluteImageUrl(w?.image_url || w?.image),
      isAlwaysTrue,
      isAlwaysFalse,
    };
  });

  const totalCount = typeof res?.meta?.total === 'number' ? res.meta.total : words.length;
  return { words, totalCount };
}
