import { api, BASE_API_URL } from './client';
import type { ExamMistake, ExamResult } from '../screens/quiz/ExamResultScreen';

export type VeroFalso = 'V' | 'F';

export interface ApiQuizQuestion {
  id: number;
  topicId: number;
  topicTitle: string;
  italian: string;
  translation: string;
  answer: VeroFalso;
  explanation: string;
  imageUrl: string | null;
}

export interface StartedExamSession {
  examId: number;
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

function resolveImageUrl(q: any): string | null {
  const raw =
    q?.image_url ||
    q?.sign?.image_url ||
    q?.road_sign?.image_url ||
    q?.image ||
    null;
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const trimmed = raw.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('/')) return `${BASE_API_URL}${trimmed}`;
  return trimmed;
}

function normalizeAnswer(val: unknown): VeroFalso {
  if (val === true || val === 1 || val === '1' || String(val).toUpperCase() === 'V' || String(val).toUpperCase() === 'TRUE' || String(val).toUpperCase() === 'VERO') {
    return 'V';
  }
  return 'F';
}

export function normalizeQuestion(q: any, idx: number, preferredLang = 'en', fallbackTopicId = 1): ApiQuizQuestion {
  const translations: any[] = Array.isArray(q?.translations) ? q.translations : [];
  const findLang = (code: string) =>
    translations.find((t) => t?.lang_code === code)?.body;

  const italian =
    q?.text_it ||
    q?.question_it ||
    q?.italian ||
    q?.body ||
    findLang('it') ||
    q?.question ||
    q?.text ||
    '';

  const translation =
    findLang(preferredLang) ||
    findLang('bn') ||
    findLang('en') ||
    q?.translation ||
    q?.text_en ||
    q?.question_en ||
    q?.text_bn ||
    '';

  const answerVal =
    q?.correct_answer ?? q?.is_true ?? q?.answer ?? q?.correct ?? false;

  return {
    id: Number(q?.id) || idx + 1,
    topicId: Number(q?.topic_id ?? q?.topic?.id) || fallbackTopicId,
    topicTitle: q?.topic?.title || q?.topic_title || q?.category || 'Practice',
    italian: String(italian),
    translation: String(translation),
    answer: normalizeAnswer(answerVal),
    explanation: String(q?.explanation || q?.note || q?.feedback || ''),
    imageUrl: resolveImageUrl(q),
  };
}

export async function fetchTopicQuestions(
  topicId?: number,
  preferredLang = 'en',
): Promise<{ topicId: number; questions: ApiQuizQuestion[] }> {
  let resolvedTopicId = topicId;
  if (!resolvedTopicId) {
    const topicsRes = await api.get<any>('/api/v1/topics?per_page=1', { timeoutMs: 8000 });
    const first = unwrapArray(topicsRes)[0];
    resolvedTopicId = Number(first?.id) || 1;
  }

  const res = await api.get<any>(`/api/v1/topics/${resolvedTopicId}/questions`, { timeoutMs: 12000 });
  const raw = unwrapArray(res);
  return {
    topicId: resolvedTopicId,
    questions: raw.map((q, idx) => normalizeQuestion(q, idx, preferredLang, resolvedTopicId)),
  };
}

export async function submitDeckAnswer(
  topicId: number,
  questionId: number,
  answer: VeroFalso,
): Promise<void> {
  await api.post(`/api/v1/decks/${topicId}/answer`, {
    question_id: questionId,
    answer: answer === 'V',
  });
}

export async function startExamSimulation(preferredLang = 'en'): Promise<StartedExamSession> {
  const res = await api.post<any>('/api/v1/exams/start', {}, { timeoutMs: 12000 });
  const data = res?.data ?? res;
  const examId = Number(data?.id ?? data?.exam_id ?? data?.exam?.id) || 0;
  const durationSeconds = Number(data?.duration_seconds ?? data?.time_limit_seconds) || 20 * 60;
  const rawQuestions = unwrapArray(data);
  return {
    examId,
    durationSeconds,
    questions: rawQuestions.map((q, idx) => normalizeQuestion(q, idx, preferredLang)),
  };
}

export async function submitExamAnswer(
  examId: number,
  questionId: number,
  answer: VeroFalso,
): Promise<void> {
  if (!examId) return;
  await api.post(`/api/v1/exams/${examId}/answer`, {
    question_id: questionId,
    answer: answer === 'V',
  });
}

export async function finishExamSimulation(
  examId: number,
  elapsedSeconds: number,
  localQuestions: ApiQuizQuestion[],
  localAnswers: Record<number, VeroFalso>,
  preferredLang = 'en',
): Promise<ExamResult> {
  let finishData: any = null;
  if (examId) {
    try {
      const res = await api.post<any>(`/api/v1/exams/${examId}/finish`, {}, { timeoutMs: 12000 });
      finishData = res?.data ?? res;
    } catch {
      finishData = null;
    }
  }

  let historyScores: number[] = [];
  let examCount = 1;
  try {
    const histRes = await api.get<any>('/api/v1/exams/history', { timeoutMs: 8000 });
    const histList = unwrapArray(histRes);
    if (histList.length > 0) {
      examCount = histList.length;
      historyScores = histList
        .slice(-8)
        .map((h: any) => Number(h?.correct_count ?? h?.score ?? 0));
    }
  } catch {
    // Fallback below
  }

  const totalQuestions = Number(finishData?.total_questions) || localQuestions.length || 30;
  const localMistakes: ExamMistake[] = [];
  let localCorrect = 0;

  localQuestions.forEach((q, idx) => {
    const userAns = localAnswers[idx + 1];
    if (userAns === q.answer) {
      localCorrect += 1;
    } else {
      localMistakes.push({
        id: String(q.id),
        questionNumber: idx + 1,
        topic: q.topicTitle,
        textIt: q.italian,
        textEn: q.translation,
        userAnswer: userAns === 'V' ? 'Vero' : userAns === 'F' ? 'Falso' : 'Unanswered',
        correctAnswer: q.answer === 'V' ? 'Vero' : 'Falso',
      });
    }
  });

  const correctAnswers =
    typeof finishData?.correct_count === 'number'
      ? finishData.correct_count
      : typeof finishData?.score === 'number'
        ? finishData.score
        : localCorrect;

  const rawMistakes = Array.isArray(finishData?.mistakes)
    ? finishData.mistakes
    : Array.isArray(finishData?.errors)
      ? finishData.errors
      : null;

  const mistakes: ExamMistake[] = rawMistakes
    ? rawMistakes.map((m: any, idx: number) => {
        const nq = normalizeQuestion(m?.question ?? m, idx, preferredLang);
        const uAns = m?.user_answer;
        return {
          id: String(nq.id),
          questionNumber: Number(m?.question_number) || idx + 1,
          topic: nq.topicTitle,
          textIt: nq.italian,
          textEn: nq.translation,
          userAnswer:
            uAns === true || uAns === 'V'
              ? 'Vero'
              : uAns === false || uAns === 'F'
                ? 'Falso'
                : 'Unanswered',
          correctAnswer: nq.answer === 'V' ? 'Vero' : 'Falso',
        };
      })
    : localMistakes;

  if (historyScores.length === 0) {
    historyScores = [correctAnswers];
  }

  return {
    examNumber: Number(finishData?.exam_number) || examCount,
    totalQuestions,
    correctAnswers,
    maxErrors: Number(finishData?.max_errors) || 3,
    durationSeconds: Number(finishData?.duration_seconds) || elapsedSeconds,
    topPercent: Number(finishData?.top_percent) || Math.max(5, 100 - Math.round((correctAnswers / totalQuestions) * 100)),
    history: historyScores,
    mistakes,
  };
}

export async function fetchErrorsReview(preferredLang = 'en'): Promise<ApiQuizQuestion[]> {
  const res = await api.get<any>('/api/v1/errors/review', { timeoutMs: 10000 });
  const raw = unwrapArray(res);
  return raw.map((item: any, idx: number) =>
    normalizeQuestion(item?.question ?? item, idx, preferredLang),
  );
}
