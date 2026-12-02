import { api } from './client';

export interface HomeDashboardData {
  streakDays: number;
  readinessPercent: number;
  readinessTitle: string;
  readinessSubtitle: string;
  videosCount: number | null;
  topicsCount: number | null;
  dictionaryCount: number | null;
  signsCount: number | null;
  eClassLive: boolean;
  eClassSubtitle: string;
  latestLearning: {
    tag: string;
    title: string;
    completed: number;
    total: number;
    percent: number;
    topicId?: number | string;
  } | null;
  unreadSupportCount: number;
  supportSubtitle: string;
}

function unwrapPayload<T = any>(res: any): T {
  if (res && typeof res === 'object' && 'data' in res && res.data !== undefined && !Array.isArray(res)) {
    return res.data as T;
  }
  return res as T;
}

function extractCount(res: any): number | null {
  if (!res) return null;
  if (typeof res?.meta?.total === 'number') return res.meta.total;
  if (typeof res?.total === 'number') return res.total;
  if (typeof res?.count === 'number') return res.count;
  if (Array.isArray(res?.data)) return res.data.length;
  if (Array.isArray(res)) return res.length;
  if (Array.isArray(res?.items)) return res.items.length;
  return null;
}

function clampPercent(val: unknown): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function toInt(val: unknown, fallback = 0): number {
  const num = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(num) ? Math.max(0, Math.round(num)) : fallback;
}

export async function fetchHomeDashboard(): Promise<HomeDashboardData> {
  const [
    streakRes,
    readinessRes,
    examsRes,
    latestRes,
    videosRes,
    topicsRes,
    dictionaryRes,
    signsRes,
    batchesRes,
    chatRes,
  ] = await Promise.allSettled([
    api.get<any>('/api/v1/streak', { timeoutMs: 8000 }),
    api.get<any>('/api/v1/stats/readiness', { timeoutMs: 8000 }),
    api.get<any>('/api/v1/exams/history', { timeoutMs: 8000 }),
    api.get<any>('/api/v1/learning/latest', { timeoutMs: 8000 }),
    api.get<any>('/api/v1/videos?per_page=1', { timeoutMs: 8000 }),
    api.get<any>('/api/v1/topics?per_page=1', { timeoutMs: 8000 }),
    api.get<any>('/api/v1/dictionary?per_page=1', { timeoutMs: 8000 }),
    api.get<any>('/api/v1/signs?per_page=1', { timeoutMs: 8000 }),
    api.get<any>('/api/v1/batches', { timeoutMs: 8000 }),
    api.get<any>('/api/v1/chat/messages', { timeoutMs: 8000 }),
  ]);

  // 1. Streak
  let streakDays = 0;
  if (streakRes.status === 'fulfilled') {
    const s = unwrapPayload(streakRes.value);
    streakDays = toInt(s?.current_streak ?? s?.streak ?? s?.days ?? s?.count, 0);
  }

  // 2. Readiness & Exam History
  let readinessPercent = 0;
  let readinessTitle = 'Start your preparation';
  let readinessSubtitle = 'Take a practice quiz or exam simulation';

  let examsPassed = 0;
  let examsTotal = 0;
  if (examsRes.status === 'fulfilled') {
    const rawExams = examsRes.value;
    const list: any[] = Array.isArray(rawExams?.data)
      ? rawExams.data
      : Array.isArray(rawExams)
        ? rawExams
        : [];
    examsTotal = typeof rawExams?.meta?.total === 'number' ? rawExams.meta.total : list.length;
    examsPassed = list.filter(
      (e) => e?.passed === true || e?.status === 'passed' || (typeof e?.errors_count === 'number' && e.errors_count <= 3),
    ).length;
  }

  if (readinessRes.status === 'fulfilled') {
    const r = unwrapPayload(readinessRes.value);
    readinessPercent = clampPercent(r?.percentage ?? r?.readiness ?? r?.score ?? r?.overall_percentage ?? 0);
    const passedFromR = toInt(r?.simulations_passed ?? r?.passed_exams, examsPassed);
    const totalFromR = toInt(r?.simulations_total ?? r?.total_exams, examsTotal);
    const daysLeft = r?.days_to_exam ?? r?.days_remaining ?? null;

    if (typeof r?.label === 'string' && r.label.trim()) {
      readinessTitle = r.label.trim();
    } else if (typeof r?.status === 'string' && r.status.trim()) {
      readinessTitle = r.status.trim();
    } else if (readinessPercent >= 75) {
      readinessTitle = 'On track to pass';
    } else if (readinessPercent >= 40) {
      readinessTitle = 'Making steady progress';
    } else if (totalFromR > 0 || readinessPercent > 0) {
      readinessTitle = 'Keep practicing daily';
    }

    if (typeof r?.subtitle === 'string' && r.subtitle.trim()) {
      readinessSubtitle = r.subtitle.trim();
    } else if (daysLeft !== null && totalFromR > 0) {
      readinessSubtitle = `Theory exam in ${daysLeft} days · ${passedFromR} of ${totalFromR} simulations passed`;
    } else if (totalFromR > 0) {
      readinessSubtitle = `${passedFromR} of ${totalFromR} exam simulations passed`;
    } else if (readinessPercent > 0) {
      readinessSubtitle = 'Complete an exam simulation to track readiness';
    }
  } else if (examsTotal > 0) {
    readinessPercent = Math.round((examsPassed / examsTotal) * 100);
    readinessTitle = readinessPercent >= 75 ? 'On track to pass' : 'Keep practicing daily';
    readinessSubtitle = `${examsPassed} of ${examsTotal} exam simulations passed`;
  }

  // 3. Counts for 6-grid cards
  const videosCount = videosRes.status === 'fulfilled' ? extractCount(videosRes.value) : null;
  const topicsCount = topicsRes.status === 'fulfilled' ? extractCount(topicsRes.value) : null;
  const dictionaryCount = dictionaryRes.status === 'fulfilled' ? extractCount(dictionaryRes.value) : null;
  const signsCount = signsRes.status === 'fulfilled' ? extractCount(signsRes.value) : null;

  // 4. E-Class batches
  let eClassLive = false;
  let eClassSubtitle = 'Live classes';
  if (batchesRes.status === 'fulfilled') {
    const rawBatches = batchesRes.value;
    const batches: any[] = Array.isArray(rawBatches?.data)
      ? rawBatches.data
      : Array.isArray(rawBatches)
        ? rawBatches
        : [];
    const activeBatch = batches.find((b) => b?.is_live || b?.live_now) || batches[0];
    if (activeBatch) {
      eClassLive = Boolean(activeBatch?.is_live || activeBatch?.live_now || activeBatch?.has_live_class);
      const timeText = activeBatch?.next_class_time || activeBatch?.schedule_time || activeBatch?.time;
      if (typeof timeText === 'string' && timeText.trim()) {
        eClassSubtitle = eClassLive ? `Live ${timeText.trim()}` : timeText.trim();
      } else if (batches.length > 0) {
        eClassSubtitle = `${batches.length} ${batches.length === 1 ? 'batch' : 'batches'}`;
      }
    }
  }

  // 5. Latest Learning
  let latestLearning: HomeDashboardData['latestLearning'] = null;
  if (latestRes.status === 'fulfilled') {
    const rawLatest = unwrapPayload(latestRes.value);
    const item = Array.isArray(rawLatest) ? rawLatest[0] : rawLatest;
    const title =
      item?.title ||
      item?.topic_title ||
      item?.topic?.title ||
      item?.lesson_title ||
      item?.name ||
      '';
    if (typeof title === 'string' && title.trim()) {
      const completed = toInt(item?.completed ?? item?.answered ?? item?.completed_count ?? item?.progress, 0);
      const total = Math.max(1, toInt(item?.total ?? item?.total_questions ?? item?.total_count, 10));
      const percent =
        item?.percentage !== undefined
          ? clampPercent(item.percentage)
          : Math.min(100, Math.round((completed / total) * 100));
      latestLearning = {
        tag: item?.mode === 'video' ? 'CONTINUE · VIDEO LESSON' : 'CONTINUE · STUDY MODE',
        title: title.trim(),
        completed,
        total,
        percent,
        topicId: item?.topic_id ?? item?.topic?.id ?? item?.id,
      };
    }
  }

  // 6. Support 24h / Chat unread count
  let unreadSupportCount = 0;
  let supportSubtitle = 'Ask our teachers anytime';
  if (chatRes.status === 'fulfilled') {
    const rawChat = chatRes.value;
    const msgs: any[] = Array.isArray(rawChat?.data)
      ? rawChat.data
      : Array.isArray(rawChat)
        ? rawChat
        : [];
    if (typeof rawChat?.unread_count === 'number') {
      unreadSupportCount = rawChat.unread_count;
    } else {
      unreadSupportCount = msgs.filter(
        (m) => m && m.is_read === false && (m.sender_type === 'teacher' || m.sender_type === 'admin' || m.from_admin === true),
      ).length;
    }
    if (unreadSupportCount > 0) {
      supportSubtitle = `Teacher replied · ${unreadSupportCount} new`;
    } else if (msgs.length > 0) {
      supportSubtitle = 'Chat with our teachers';
    }
  }

  return {
    streakDays,
    readinessPercent,
    readinessTitle,
    readinessSubtitle,
    videosCount,
    topicsCount,
    dictionaryCount,
    signsCount,
    eClassLive,
    eClassSubtitle,
    latestLearning,
    unreadSupportCount,
    supportSubtitle,
  };
}
