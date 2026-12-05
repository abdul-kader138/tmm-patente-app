import { api } from './client';

export interface EClassBatch {
  id: string;
  name: string;
  instructor: string;
  language: string;
  isLive: boolean;
  startsAt: string | null;
  joinUrl: string | null;
  viewers: number | null;
}

export interface EClassSession {
  id: string;
  batchId: string | null;
  batchName: string | null;
  title: string;
  instructor: string;
  language: string;
  startsAt: string | null;
  durationMinutes: number | null;
  isLive: boolean;
  viewers: number | null;
  joinUrl: string | null;
}

export interface EClassOverview {
  batches: EClassBatch[];
  sessions: EClassSession[];
  liveSession: EClassSession | null;
  /** True when the API returned no scheduled class, so the screen keeps its design snapshot. */
  pending: boolean;
}

export interface EClassTimeLabel {
  clock: string;
  zone: string;
}

const ID_KEYS = ['id', 'batch_id', 'class_id', 'session_id', 'uuid'];
const TITLE_KEYS = ['title', 'topic', 'subject', 'name', 'class_title'];
const INSTRUCTOR_KEYS = ['instructor_name', 'teacher_name', 'instructor', 'teacher', 'mentor', 'host_name'];
const LANGUAGE_KEYS = ['language', 'languages', 'lang', 'language_name', 'locale'];
const START_KEYS = ['starts_at', 'scheduled_at', 'start_time', 'date_time', 'datetime', 'time', 'date'];
const DURATION_KEYS = ['duration_minutes', 'duration', 'length_minutes'];
const VIEWERS_KEYS = ['viewers_count', 'watching_count', 'attendance_count', 'participants_count', 'viewers', 'watching'];
const JOIN_KEYS = ['join_url', 'meeting_url', 'room_url', 'live_url'];
const EMBEDDED_CLASS_KEYS = ['classes', 'sessions', 'schedule', 'class_schedule', 'lessons'];

const LANGUAGE_NAMES: Record<string, string> = {
  bn: 'Bangla',
  bangla: 'Bangla',
  bengali: 'Bangla',
  it: 'Italiano',
  italiano: 'Italiano',
  italian: 'Italiano',
  en: 'English',
  english: 'English',
};

const ZONE_BY_OFFSET: Record<string, string> = {
  '+01:00': 'CET',
  '+02:00': 'CEST',
  '+00:00': 'UTC',
  Z: 'UTC',
};

/** How many batches we are willing to query for their class list. */
const MAX_BATCHES = 4;

function unwrapArray(res: any): any[] {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.data)) return res.data;
  if (Array.isArray(res?.items)) return res.items;
  return [];
}

function pick(source: any, keys: string[]): unknown {
  if (!source || typeof source !== 'object') return undefined;
  for (const key of keys) {
    const value = source[key];
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

function pickString(source: any, keys: string[]): string | null {
  const value = pick(source, keys);
  if (value === undefined || typeof value === 'object') return null;
  const text = String(value).trim();
  return text.length > 0 ? text : null;
}

function toInt(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(num) ? Math.max(0, Math.round(num)) : null;
}

function isLiveOf(raw: any): boolean {
  if (!raw || typeof raw !== 'object') return false;
  if (raw.is_live !== undefined) return Boolean(raw.is_live);
  if (raw.live_now !== undefined) return Boolean(raw.live_now);
  if (raw.has_live_class !== undefined) return Boolean(raw.has_live_class);
  return String(raw.status ?? '').toLowerCase() === 'live';
}

/** 'bn' -> 'Bangla', 'bn,it' -> 'Bangla + Italiano', 'Bangla' unchanged. */
export function formatLanguage(raw: unknown): string {
  if (raw === null || raw === undefined) return '';

  const parts = String(raw)
    .split(/[,+/|&]/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .map((part) => LANGUAGE_NAMES[part.toLowerCase()] ?? part);

  return parts.filter((part, index) => parts.indexOf(part) === index).join(' + ');
}

/** Splits a schedule timestamp into the clock label and the CET/CEST zone label. */
export function timeFromIso(value: string | null): EClassTimeLabel {
  if (!value) return { clock: '', zone: '' };

  const match = /T(\d{1,2}):(\d{2})/.exec(value) ?? /^(\d{1,2}):(\d{2})/.exec(value.trim());
  if (!match) return { clock: '', zone: '' };

  const offset = /([+-]\d{2}:\d{2}|Z)$/.exec(value.trim());
  const offsetKey = offset ? offset[1] : '';

  return {
    clock: `${match[1].padStart(2, '0')}:${match[2]}`,
    zone: ZONE_BY_OFFSET[offsetKey] ?? '',
  };
}

/** YYYY-MM-DD key used to group classes into the day selector. */
export function dateKeyOf(value: string | null): string | null {
  if (!value) return null;

  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (match) return `${match[1]}-${match[2]}-${match[3]}`;

  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return null;

  const date = new Date(parsed);
  const pad = (input: number) => String(input).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function normalizeBatch(raw: any): EClassBatch | null {
  const id = pickString(raw, ID_KEYS);
  if (!id) return null;

  return {
    id,
    name: pickString(raw, TITLE_KEYS) ?? `Batch ${id}`,
    instructor: pickString(raw, INSTRUCTOR_KEYS) ?? '',
    language: formatLanguage(pick(raw, LANGUAGE_KEYS)),
    isLive: isLiveOf(raw),
    startsAt: pickString(raw, START_KEYS),
    joinUrl: pickString(raw, JOIN_KEYS),
    viewers: toInt(pick(raw, VIEWERS_KEYS)),
  };
}

/** Class ids are only unique inside their batch, so prefix them for lists and dedupe. */
function buildSessionId(raw: any, index: number, batch: EClassBatch | null): string {
  const rawId = pickString(raw, ID_KEYS) ?? String(index + 1);
  return batch ? batch.id + ':' + rawId : rawId;
}

function normalizeSession(raw: any, index: number, batch: EClassBatch | null): EClassSession {
  return {
    id: buildSessionId(raw, index, batch),
    batchId: batch?.id ?? null,
    batchName: batch?.name ?? null,
    title: pickString(raw, TITLE_KEYS) ?? batch?.name ?? `Class ${index + 1}`,
    instructor: pickString(raw, INSTRUCTOR_KEYS) ?? batch?.instructor ?? '',
    language: formatLanguage(pick(raw, LANGUAGE_KEYS)) || batch?.language || '',
    startsAt: pickString(raw, START_KEYS),
    durationMinutes: toInt(pick(raw, DURATION_KEYS)),
    isLive: isLiveOf(raw) || isLiveOf(batch),
    viewers: toInt(pick(raw, VIEWERS_KEYS)) ?? batch?.viewers ?? null,
    joinUrl: pickString(raw, JOIN_KEYS) ?? batch?.joinUrl ?? null,
  };
}

function embeddedClasses(raw: any): any[] {
  for (const key of EMBEDDED_CLASS_KEYS) {
    if (Array.isArray(raw?.[key])) return raw[key];
  }
  return [];
}

function sessionFromBatch(batch: EClassBatch): EClassSession {
  return {
    id: `${batch.id}-live`,
    batchId: batch.id,
    batchName: batch.name,
    title: batch.name,
    instructor: batch.instructor,
    language: batch.language,
    startsAt: batch.startsAt,
    durationMinutes: null,
    isLive: true,
    viewers: batch.viewers,
    joinUrl: batch.joinUrl,
  };
}

function timeValue(value: string | null): number {
  if (!value) return Number.MAX_SAFE_INTEGER;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? Number.MAX_SAFE_INTEGER : parsed;
}

/**
 * E-Class overview: batches plus every scheduled/live class we can reach.
 * Batches that already embed their classes are not queried again, and a failing
 * class endpoint leaves the rest of the schedule usable (silent-fallback policy).
 */
export async function fetchEClassOverview(): Promise<EClassOverview> {
  const batchesResponse = await api
    .get<any>('/api/v1/batches', { timeoutMs: 8000 })
    .catch(() => null);

  const rawBatches = batchesResponse ? unwrapArray(batchesResponse) : [];
  const entries: { raw: any; batch: EClassBatch }[] = [];

  rawBatches.forEach((raw) => {
    const batch = normalizeBatch(raw);
    if (batch) entries.push({ raw, batch });
  });

  const collected: { batch: EClassBatch; list: any[] }[] = [];
  const remoteTargets: EClassBatch[] = [];

  entries.forEach(({ raw, batch }) => {
    const embedded = embeddedClasses(raw);
    if (embedded.length > 0) {
      collected.push({ batch, list: embedded });
    } else {
      remoteTargets.push(batch);
    }
  });

  const remoteResults = await Promise.allSettled(
    remoteTargets.slice(0, MAX_BATCHES).map(async (batch) => {
      const res = await api.get<any>(
        `/api/v1/batches/${encodeURIComponent(batch.id)}/classes`,
        { timeoutMs: 8000 },
      );
      return { batch, list: unwrapArray(res) };
    }),
  );

  remoteResults.forEach((result) => {
    if (result.status === 'fulfilled') collected.push(result.value);
  });

  const sessions: EClassSession[] = [];
  const seen = new Set<string>();

  collected.forEach(({ batch, list }) => {
    list.forEach((raw, index) => {
      const session = normalizeSession(raw, index, batch);
      if (seen.has(session.id)) return;
      seen.add(session.id);
      sessions.push(session);
    });
  });

  sessions.sort((a, b) => timeValue(a.startsAt) - timeValue(b.startsAt));

  const batches = entries.map((entry) => entry.batch);
  const liveBatch = batches.find((batch) => batch.isLive) ?? null;

  return {
    batches,
    sessions,
    liveSession: sessions.find((session) => session.isLive) ?? (liveBatch ? sessionFromBatch(liveBatch) : null),
    pending: sessions.length === 0,
  };
}
