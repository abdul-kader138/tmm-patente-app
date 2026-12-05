import AsyncStorage from '@react-native-async-storage/async-storage';
import { api, ApiError, isMissingEndpointError } from './client';
import { normalizeQuestion } from './quizApi';

/* -------------------------------------------------------------------------- */
/*  Types                                                                     */
/* -------------------------------------------------------------------------- */

export type ChallengeMode = 'friend' | 'random' | 'batch';
export type ChallengeOutcome = 'Won' | 'Lost' | 'Draw';
export type ChallengeInviteStatus = 'waiting' | 'active' | 'finished';

/** One finished 1-vs-1 duel, as shown in the RECENT DUELS list. */
export interface ChallengeDuel {
  id: string;
  opponent: string;
  opponentInitials: string;
  userScore: number;
  opponentScore: number;
  outcome: ChallengeOutcome;
  playedAt: string | null;
}

/** The rotating live quiz slot shown in the banner. */
export interface LiveQuizSlot {
  startsAt: string;
  learners: number;
  badge: number;
}

/** An open room / invite created from this lobby. */
export interface ChallengeInvite {
  id: string;
  code: string;
  mode: ChallengeMode;
  status: ChallengeInviteStatus;
  roomId: number | null;
  opponent: string | null;
  questionsCount: number;
  createdAt: string | null;
}

/** Score line the app posts back once a duel is over. */
export interface ChallengeResultPayload {
  roomId: number | null;
  inviteCode: string | null;
  mode: ChallengeMode;
  userScore: number;
  opponentScore: number;
  questionsCount: number;
  durationSeconds: number | null;
  finishedAt: string;
}

export interface ChallengeLobby {
  playerCode: string;
  liveQuiz: LiveQuizSlot | null;
  duels: ChallengeDuel[];
  invites: ChallengeInvite[];
  /** A finished room whose score still has to be accepted by the backend. */
  pendingResult: ChallengeResultPayload | null;
  /** True when the payload carried nothing usable, so the screen keeps its snapshot. */
  pending: boolean;
}

/* -------------------------------------------------------------------------- */
/*  Endpoint candidates                                                       */
/* -------------------------------------------------------------------------- */

// The lobby fan-out points at the documented duel surface first and falls back to
// the public profile payload, which carries the player code on every deploy.
const LOBBY_PATHS = ['/api/v1/duel/lobby', '/api/v1/duel/profile', '/api/v1/duel'];

const INVITE_PATHS = ['/api/v1/duel/invite', '/api/v1/duel/rooms', '/api/v1/challenges'];

const RESULT_PATHS = ['/api/v1/duel/result', '/api/v1/duel/results', '/api/v1/challenges/result'];

const RESULT_QUEUE_KEY = 'tmm:challenge-results:v1';
const RESULT_QUEUE_LIMIT = 20;

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                   */
/* -------------------------------------------------------------------------- */

function pickText(...candidates: unknown[]): string {
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  }
  return '';
}

function toInt(value: unknown, fallback = 0): number {
  const num = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(num) ? Math.max(0, Math.round(num)) : fallback;
}

function toNullableInt(value: unknown): number | null {
  const num = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : null;
}

function pickArray(payload: any, keys: string[]): any[] {
  if (Array.isArray(payload)) return payload;
  for (const key of keys) {
    const value = payload?.[key];
    if (Array.isArray(value)) return value;
    if (Array.isArray(value?.data)) return value.data;
  }
  return [];
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

/** Maps "won"/"win"/1 or a bare score line onto the three badge states. */
export function normalizeOutcome(
  raw: unknown,
  userScore: number,
  opponentScore: number,
): ChallengeOutcome {
  const text = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (text === 'w' || text.includes('win') || text.includes('victor')) return 'Won';
  if (text === 'l' || text.includes('los') || text.includes('defeat')) return 'Lost';
  if (text.includes('draw') || text.includes('tie') || text.includes('pari')) return 'Draw';
  if (userScore > opponentScore) return 'Won';
  if (userScore < opponentScore) return 'Lost';
  return 'Draw';
}

function normalizeDuel(raw: any, index: number): ChallengeDuel {
  const userScore = toInt(raw?.user_score ?? raw?.my_score ?? raw?.score ?? raw?.correct, 0);
  const opponentScore = toInt(
    raw?.opponent_score ?? raw?.rival_score ?? raw?.opponent?.score ?? raw?.wrong,
    0,
  );
  const opponent =
    pickText(raw?.opponent?.name, raw?.opponent_name, raw?.rival_name, raw?.opponent, raw?.challenger) ||
    'Opponent';

  return {
    id: String(raw?.id ?? raw?.uuid ?? raw?.duel_id ?? index),
    opponent,
    opponentInitials: pickText(raw?.opponent?.initials, raw?.opponent_initials) || initialsOf(opponent),
    userScore,
    opponentScore,
    outcome: normalizeOutcome(raw?.result ?? raw?.outcome ?? raw?.status, userScore, opponentScore),
    playedAt: pickText(raw?.played_at, raw?.finished_at, raw?.created_at) || null,
  };
}

function modeOf(raw: any): ChallengeMode {
  const text = pickText(raw?.mode, raw?.type, raw?.kind).toLowerCase();
  if (text.includes('random')) return 'random';
  if (text.includes('batch') || text.includes('class')) return 'batch';
  return 'friend';
}

function statusOf(raw: any): ChallengeInviteStatus {
  const text = pickText(raw?.status, raw?.state).toLowerCase();
  if (text.includes('active') || text.includes('playing') || text.includes('ongoing')) return 'active';
  if (text.includes('finish') || text.includes('complete') || text.includes('closed')) return 'finished';
  return 'waiting';
}

function normalizeInvite(raw: any, index: number): ChallengeInvite {
  return {
    id: String(raw?.id ?? raw?.uuid ?? raw?.room_id ?? index),
    code: pickText(raw?.code, raw?.invite_code, raw?.room_code, raw?.pin),
    mode: modeOf(raw),
    status: statusOf(raw),
    roomId: toNullableInt(raw?.room_id ?? raw?.duel_id ?? raw?.id),
    opponent: pickText(raw?.opponent?.name, raw?.opponent_name, raw?.opponent) || null,
    questionsCount: toInt(raw?.questions_count ?? raw?.questions, 10),
    createdAt: pickText(raw?.created_at, raw?.expires_at) || null,
  };
}

function normalizeLiveQuiz(raw: any): LiveQuizSlot | null {
  if (!raw || typeof raw !== 'object') return null;
  const startsAt = pickText(raw?.starts_at, raw?.start_time, raw?.time, raw?.startsAt);
  if (!startsAt) return null;
  return {
    startsAt,
    learners: toInt(raw?.learners ?? raw?.participants ?? raw?.joined, 0),
    badge: toInt(raw?.badge ?? raw?.reward ?? raw?.points, 50),
  };
}

function normalizePendingResult(raw: any): ChallengeResultPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const userScore = toInt(raw?.user_score ?? raw?.my_score ?? raw?.score, 0);
  const opponentScore = toInt(raw?.opponent_score ?? raw?.rival_score, 0);
  const roomId = toNullableInt(raw?.room_id ?? raw?.duel_id ?? raw?.id);
  const inviteCode = pickText(raw?.invite_code, raw?.code, raw?.room_code) || null;
  if (roomId === null && !inviteCode && userScore === 0 && opponentScore === 0) return null;

  return {
    roomId,
    inviteCode,
    mode: modeOf(raw),
    userScore,
    opponentScore,
    questionsCount: toInt(raw?.questions_count ?? raw?.questions, 10),
    durationSeconds: toNullableInt(raw?.duration_seconds ?? raw?.duration),
    finishedAt: pickText(raw?.finished_at, raw?.played_at, raw?.created_at) || new Date().toISOString(),
  };
}

/* -------------------------------------------------------------------------- */
/*  Transport helpers                                                         */
/* -------------------------------------------------------------------------- */

async function getFirstAvailable(paths: string[], timeoutMs = 12000): Promise<any> {
  let lastError: unknown = null;
  for (const path of paths) {
    try {
      return await api.get<any>(path, { timeoutMs });
    } catch (error) {
      lastError = error;
      if (!isMissingEndpointError(error)) throw error;
    }
  }
  throw lastError ?? new ApiError('Challenge service is not available yet.', 404);
}

async function postFirstAvailable(
  paths: string[],
  body: Record<string, unknown>,
  timeoutMs = 15000,
): Promise<any> {
  let lastError: unknown = null;
  for (const path of paths) {
    try {
      return await api.post<any>(path, body, { timeoutMs });
    } catch (error) {
      lastError = error;
      if (!isMissingEndpointError(error)) throw error;
    }
  }
  throw lastError ?? new ApiError('Challenge service is not available yet.', 404);
}

/* -------------------------------------------------------------------------- */
/*  Result queue (offline / not-yet-published endpoints)                      */
/* -------------------------------------------------------------------------- */

async function readQueue(): Promise<ChallengeResultPayload[]> {
  try {
    const raw = await AsyncStorage.getItem(RESULT_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ChallengeResultPayload[]) : [];
  } catch {
    return [];
  }
}

async function writeQueue(queue: ChallengeResultPayload[]): Promise<void> {
  try {
    await AsyncStorage.setItem(RESULT_QUEUE_KEY, JSON.stringify(queue.slice(-RESULT_QUEUE_LIMIT)));
  } catch {
    // A full disk must never break the duel flow; the result just stays unsynced.
  }
}

function resultKey(payload: ChallengeResultPayload): string {
  return [payload.roomId ?? 'x', payload.inviteCode ?? 'x', payload.finishedAt].join('|');
}

async function enqueueResult(payload: ChallengeResultPayload): Promise<void> {
  const queue = await readQueue();
  const key = resultKey(payload);
  if (queue.some((item) => resultKey(item) === key)) return;
  queue.push(payload);
  await writeQueue(queue);
}

function resultBody(payload: ChallengeResultPayload): Record<string, unknown> {
  return {
    room_id: payload.roomId,
    invite_code: payload.inviteCode,
    mode: payload.mode,
    user_score: payload.userScore,
    opponent_score: payload.opponentScore,
    questions_count: payload.questionsCount,
    duration_seconds: payload.durationSeconds,
    finished_at: payload.finishedAt,
  };
}

async function postResult(payload: ChallengeResultPayload): Promise<void> {
  const scoped = payload.roomId
    ? [
        '/api/v1/duel/' + payload.roomId + '/result',
        '/api/v1/duels/' + payload.roomId + '/result',
        '/api/v1/challenges/' + payload.roomId + '/result',
        ...RESULT_PATHS,
      ]
    : RESULT_PATHS;

  await postFirstAvailable(scoped, resultBody(payload), 8000);
}

/* -------------------------------------------------------------------------- */
/*  Public API                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Reads the challenge lobby: player code, live-quiz slot, recent duels and any
 * open invite. Throws when every candidate endpoint is missing, so the screen can
 * fall back to its design snapshot behind <DemoBadge />.
 */
export async function fetchChallengeLobby(): Promise<ChallengeLobby> {
  const raw = await getFirstAvailable(LOBBY_PATHS);
  const root = raw?.data && typeof raw.data === 'object' ? raw.data : raw;

  const playerCode = pickText(
    root?.player_code,
    root?.duel_code,
    root?.code,
    root?.user?.duel_code,
    root?.profile?.player_code,
  );
  const duels = pickArray(root, ['duels', 'recent_duels', 'history', 'results']).map(normalizeDuel);
  const invites = pickArray(root, ['invites', 'active_rooms', 'rooms', 'challenges']).map(normalizeInvite);
  const liveQuiz = normalizeLiveQuiz(root?.live_quiz ?? root?.live ?? root?.liveQuiz);
  const pendingResult = normalizePendingResult(
    root?.pending_result ?? root?.unsynced_result ?? root?.result_to_submit,
  );

  // Results recorded while offline drain in the background, so a slow retry can
  // never hold the lobby hostage.
  void flushQueuedResults().catch(() => undefined);

  return {
    playerCode,
    liveQuiz,
    duels,
    invites,
    pendingResult,
    pending: !playerCode && duels.length === 0 && invites.length === 0 && !liveQuiz,
  };
}

/**
 * Opens a challenge room / invite. Throws when the endpoint is missing so the
 * caller can keep the demo code and still navigate into the room.
 */
export async function createChallengeInvite(
  mode: ChallengeMode,
  questionsCount = 10,
): Promise<ChallengeInvite> {
  const raw = await postFirstAvailable(INVITE_PATHS, {
    mode,
    questions_count: questionsCount,
  });
  return normalizeInvite(raw?.data && typeof raw.data === 'object' ? raw.data : raw, 0);
}

/**
 * Posts one duel score. Never throws: when the endpoint is missing (or the phone
 * is offline) the score is queued and retried on the next lobby load.
 */
export async function submitChallengeResult(payload: ChallengeResultPayload): Promise<boolean> {
  try {
    await postResult(payload);
    return true;
  } catch {
    await enqueueResult(payload);
    return false;
  }
}

/** Retries every queued score. Returns how many the backend accepted. */
export async function flushQueuedResults(): Promise<number> {
  const queue = await readQueue();
  if (queue.length === 0) return 0;

  // A bounded batch keeps one refresh from turning into a long upload queue.
  const batch = queue.slice(0, 5);
  const remaining: ChallengeResultPayload[] = queue.slice(batch.length);
  let synced = 0;

  for (const payload of batch) {
    try {
      await postResult(payload);
      synced += 1;
    } catch {
      // Missing endpoints keep waiting for the deploy; real failures keep the
      // score queued for the next refresh instead of dropping it.
      remaining.push(payload);
    }
  }

  await writeQueue(remaining);
  return synced;
}

/** Renders an ISO timestamp as the compact "12 Mar" label used by the list. */
export function formatDuelDate(value: string | null): string {
  if (!value) return '';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return parsed.getDate() + ' ' + months[parsed.getMonth()];
}
/* -------------------------------------------------------------------------- */
/*  Live duel state                                                           */
/* -------------------------------------------------------------------------- */

export type DuelStatus = 'waiting' | 'active' | 'finished';
export type DuelRoundResult = 'correct' | 'wrong' | 'pending';

/** One question of the running duel, already shaped like a quiz card. */
export interface DuelQuestion {
  id: number;
  italian: string;
  translation: string;
  imageUrl: string | null;
  /** Null until the backend reveals the correct answer for the round. */
  answer: 'V' | 'F' | null;
}

export interface DuelState {
  duelId: string | null;
  status: DuelStatus;
  opponent: string;
  opponentInitials: string | null;
  userScore: number;
  opponentScore: number;
  /** Zero-based index of the question on screen. */
  questionIndex: number;
  questionsCount: number;
  secondsLeft: number;
  question: DuelQuestion | null;
  opponentAnswered: boolean;
  results: DuelRoundResult[];
  finishedAt: string | null;
  /** True when the payload carried nothing usable, so the screen keeps its snapshot. */
  pending: boolean;
}

const DUEL_STATE_FALLBACK_PATHS = ['/api/v1/duel/state', '/api/v1/duel/active'];

function duelStatePaths(duelId: string | null): string[] {
  if (!duelId) return DUEL_STATE_FALLBACK_PATHS;
  const id = encodeURIComponent(duelId);
  return [
    '/api/v1/duel/' + id + '/state',
    '/api/v1/duels/' + id + '/state',
    '/api/v1/challenges/' + id + '/state',
    ...DUEL_STATE_FALLBACK_PATHS,
  ];
}

function duelStatusOf(raw: any): DuelStatus {
  const text = pickText(raw?.status, raw?.state, raw?.phase).toLowerCase();
  if (text.includes('wait') || text.includes('pending') || text.includes('lobby')) return 'waiting';
  if (text.includes('finish') || text.includes('complete') || text.includes('over') || text.includes('closed')) {
    return 'finished';
  }
  return 'active';
}

function duelAnswerOf(raw: any): 'V' | 'F' | null {
  const value = raw?.correct_answer ?? raw?.answer ?? raw?.is_true ?? raw?.correct ?? null;
  if (value === null || value === undefined || value === '') return null;
  if (value === true || value === 1 || value === '1') return 'V';
  if (value === false || value === 0 || value === '0') return 'F';
  const text = String(value).trim().toUpperCase();
  if (text === 'V' || text === 'VERO' || text === 'TRUE' || text === 'T') return 'V';
  if (text === 'F' || text === 'FALSO' || text === 'FALSE') return 'F';
  return null;
}

function normalizeDuelQuestion(raw: any): DuelQuestion | null {
  if (!raw || typeof raw !== 'object') return null;
  const shaped = normalizeQuestion(raw, 0);
  if (!shaped.italian && !shaped.imageUrl) return null;
  return {
    id: shaped.id,
    italian: shaped.italian,
    translation: shaped.translation,
    imageUrl: shaped.imageUrl,
    answer: duelAnswerOf(raw),
  };
}

function normalizeRounds(raw: any): DuelRoundResult[] {
  return pickArray(raw, ['results', 'answers', 'rounds', 'history']).map((item) => {
    if (item === true || item === 1 || item === 'correct' || item === 'right') return 'correct';
    if (item === false || item === 0 || item === 'wrong' || item === 'incorrect') return 'wrong';
    const ok = item?.correct ?? item?.is_correct ?? item?.ok;
    if (ok === true) return 'correct';
    if (ok === false) return 'wrong';
    return 'pending';
  });
}

function normalizeDuelState(raw: any, duelId: string | null): DuelState {
  const root = raw?.data && typeof raw.data === 'object' ? raw.data : raw;
  const node = root?.duel ?? root?.room ?? root;

  const opponent = pickText(
    node?.opponent?.name,
    node?.opponent_name,
    node?.rival?.name,
    node?.rival_name,
    root?.opponent_name,
  );
  const question = normalizeDuelQuestion(node?.question ?? node?.current_question ?? root?.question);
  const questionIndex = Math.max(0, toInt(
    node?.question_index ?? node?.current_index ?? node?.index,
    Math.max(0, toInt(node?.question_number ?? node?.current_question_index, 1) - 1),
  ));

  const userScore = toInt(node?.user_score ?? node?.my_score ?? node?.scores?.you, 0);
  const opponentScore = toInt(
    node?.opponent_score ?? node?.rival_score ?? node?.scores?.opponent ?? node?.opponent?.score,
    0,
  );

  return {
    duelId: pickText(node?.id, node?.duel_id, node?.room_id, root?.duel_id) || duelId,
    status: duelStatusOf(node),
    opponent: opponent || 'Opponent',
    opponentInitials: pickText(node?.opponent?.initials, node?.opponent_initials) || null,
    userScore,
    opponentScore,
    questionIndex,
    questionsCount: Math.max(1, toInt(node?.questions_count ?? node?.total_questions, 10)),
    secondsLeft: toInt(node?.seconds_left ?? node?.time_left ?? node?.remaining_seconds, 0),
    question,
    opponentAnswered: Boolean(
      node?.opponent_answered ?? node?.opponent?.answered ?? node?.opponent_locked,
    ),
    results: normalizeRounds(node),
    finishedAt: pickText(node?.finished_at, node?.ended_at, root?.finished_at) || null,
    pending: !opponent && !question && userScore === 0 && opponentScore === 0,
  };
}

/**
 * Reads the live state of one duel room (`/api/v1/duel/{id}/state`). Throws when
 * every candidate endpoint is missing, so the screen keeps its design snapshot
 * behind <DemoBadge />.
 */
export async function fetchDuelState(duelId: string | null, timeoutMs = 8000): Promise<DuelState> {
  const raw = await getFirstAvailable(duelStatePaths(duelId), timeoutMs);
  return normalizeDuelState(raw, duelId);
}
