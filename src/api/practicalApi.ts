import { api, isMissingEndpointError } from './client';

export interface PracticalLesson {
  id: string | null;
  title: string;
  /** Display date, e.g. "Tuesday, 24 November". */
  dateTitle: string;
  dayNum: string;
  dayName: string;
  /** Display time, e.g. "18:00" or "18:00 CET". */
  time: string;
  instructor: string;
  duration: string;
  phone: string;
  topic: string;
}

export interface PracticalDashboard {
  lesson: PracticalLesson | null;
  validUntil: string | null;
  attemptsLeft: number | null;
  status: string | null;
  /** True when the endpoint answered but returned nothing usable. */
  pending: boolean;
}

export interface BookLessonInput {
  city: string;
  topic: string;
  /** Display date coming from the booking sheet, e.g. "Thursday, 24 Oct". */
  date: string;
  time: string;
  instructor: string;
}

const TIMEOUT_MS = 8000;
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const DAY_KEYS = ['date', 'lesson_date', 'preferred_date', 'scheduled_at', 'starts_at', 'datetime', 'start_date'];
const TIME_KEYS = ['time', 'slot', 'start_time', 'hour'];
const DURATION_KEYS = ['duration_minutes', 'duration', 'length_minutes', 'minutes'];
const TITLE_KEYS = ['title', 'topic', 'subject', 'name', 'lesson_title'];
const INSTRUCTOR_KEYS = ['instructor_name', 'instructor', 'teacher', 'trainer', 'coach'];
const PHONE_KEYS = ['phone', 'phone_number', 'mobile', 'contact_phone', 'telephone'];
const EXPIRY_KEYS = ['expires_at', 'valid_until', 'expiry_date', 'expires_on', 'expiry'];
const ATTEMPT_KEYS = ['exam_attempts_remaining', 'attempts_left', 'remaining_attempts', 'attempts_remaining'];

function pick(source: any, keys: string[]): any {
  if (!source || typeof source !== 'object') return undefined;
  for (const key of keys) {
    const value = source[key];
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

function toInt(value: any): number | null {
  const parsed = typeof value === 'number' ? value : parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function pad2(value: number): string {
  return value < 10 ? '0' + String(value) : String(value);
}

/** "2027-05-09" -> "9 May 2027"; anything else is returned untouched. */
function formatValidUntil(value: any): string | null {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (!match) return text;
  const monthIndex = parseInt(match[2], 10) - 1;
  const day = parseInt(match[3], 10);
  const month = MONTH_NAMES[monthIndex];
  if (!month) return text;
  return String(day) + ' ' + month + ' ' + match[1];
}

interface DateParts {
  dateTitle: string;
  dayNum: string;
  dayName: string;
}

function datePartsFromIso(value: any): DateParts | null {
  const text = typeof value === 'string' ? value.trim() : '';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (!match) return null;
  const monthIndex = parseInt(match[2], 10) - 1;
  const day = parseInt(match[3], 10);
  const month = MONTH_NAMES[monthIndex];
  if (!month) return null;
  const date = new Date(parseInt(match[1], 10), monthIndex, day);
  const weekday = DAY_NAMES[date.getDay()] ?? '';
  return {
    dateTitle: weekday + ', ' + String(day) + ' ' + month,
    dayNum: String(day),
    dayName: weekday.slice(0, 3).toUpperCase(),
  };
}

function datePartsFromDisplay(value: any): DateParts | null {
  const text = typeof value === 'string' ? value.trim() : '';
  const match = /(\d{1,2})\s+([A-Za-z]+)/.exec(text);
  if (!match) return null;
  const weekday = text.split(',')[0]?.trim() ?? '';
  return {
    dateTitle: text,
    dayNum: match[1],
    dayName: weekday.slice(0, 3).toUpperCase() || match[2].slice(0, 3).toUpperCase(),
  };
}

/** "18:00 CET" stays as is, an ISO timestamp collapses to "18:00". */
function formatTime(value: any): string | null {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return null;
  const iso = /T(\d{2}:\d{2})/.exec(text);
  if (iso) return iso[1];
  const clock = /^(\d{1,2}:\d{2})\s*([A-Za-z]{1,5})?$/.exec(text);
  if (clock) return clock[2] ? clock[1] + ' ' + clock[2] : clock[1];
  return text;
}

function formatDuration(value: any): string | null {
  const minutes = toInt(value);
  if (minutes === null || minutes <= 0) return typeof value === 'string' ? value : null;
  return String(minutes) + ' min';
}

function normalizeLesson(raw: any): PracticalLesson | null {
  if (!raw || typeof raw !== 'object') return null;

  const instructorRaw = pick(raw, INSTRUCTOR_KEYS);
  const instructorObject = instructorRaw && typeof instructorRaw === 'object' ? instructorRaw : raw;
  const instructor =
    typeof instructorRaw === 'string'
      ? instructorRaw
      : String(pick(instructorObject, INSTRUCTOR_KEYS.concat(['full_name', 'display_name'])) ?? 'Instructor');

  const rawDate = pick(raw, DAY_KEYS);
  const parts = datePartsFromIso(rawDate) ?? datePartsFromDisplay(rawDate) ?? {
    dateTitle: 'Date to be confirmed',
    dayNum: '--',
    dayName: 'TBC',
  };

  const title = String(pick(raw, TITLE_KEYS) ?? 'Driving lesson');
  const idRaw = pick(raw, ['id', 'lesson_id', 'booking_id', 'uuid']);

  return {
    id: idRaw === undefined ? null : String(idRaw),
    title,
    dateTitle: parts.dateTitle,
    dayNum: parts.dayNum,
    dayName: parts.dayName,
    time: formatTime(pick(raw, TIME_KEYS)) ?? '--:--',
    instructor: instructor.charAt(0).toUpperCase() + instructor.slice(1),
    duration: formatDuration(pick(raw, DURATION_KEYS)) ?? '45 min',
    phone: String(pick(instructorObject, PHONE_KEYS) ?? pick(raw, PHONE_KEYS) ?? ''),
    topic: title,
  };
}

/** Builds the ISO `preferred_date` the backend expects from the sheet's display date. */
export function isoFromDisplayDate(display: string): string | null {
  const match = /(\d{1,2})\s+([A-Za-z]+)/.exec(display ?? '');
  if (!match) return null;
  const day = parseInt(match[1], 10);
  const monthToken = match[2].toLowerCase().slice(0, 3);
  const monthIndex = MONTH_NAMES.findIndex((name) => name.toLowerCase().slice(0, 3) === monthToken);
  if (monthIndex < 0 || !Number.isFinite(day)) return null;

  const today = new Date();
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  let year = today.getFullYear();
  if (new Date(year, monthIndex, day).getTime() < todayMidnight.getTime()) year += 1;
  return String(year) + '-' + pad2(monthIndex + 1) + '-' + pad2(day);
}

/**
 * Practical driving dashboard: foglio rosa status and the next booked lesson.
 * Throws when the endpoint is missing so `useApiResource` can flag the screen as demo.
 */
export async function fetchPracticalDashboard(): Promise<PracticalDashboard> {
  const res = await api.get<any>('/api/v1/practical/dashboard', { timeoutMs: TIMEOUT_MS });
  const source = res?.data && typeof res.data === 'object' ? res.data : res ?? {};

  const foglio = pick(source, ['foglio_rosa', 'foglioRosa', 'license', 'permit']) ?? {};
  const lessonRaw = pick(source, ['upcoming_lesson', 'upcomingLesson', 'next_lesson', 'lesson']);
  const lesson = normalizeLesson(lessonRaw);

  const validUntil = formatValidUntil(pick(foglio, EXPIRY_KEYS) ?? pick(source, EXPIRY_KEYS));
  const attemptsLeft = toInt(pick(foglio, ATTEMPT_KEYS) ?? pick(source, ATTEMPT_KEYS));
  const statusRaw = pick(foglio, ['status', 'state']);
  const status = statusRaw === undefined ? null : String(statusRaw);

  return {
    lesson,
    validUntil,
    attemptsLeft,
    status,
    pending: lesson === null && validUntil === null && attemptsLeft === null && status === null,
  };
}

/**
 * Books a lesson. Returns `null` when the endpoint is not built yet, so the screen keeps
 * its optimistic booking, and rethrows real failures (validation, server errors).
 */
export async function bookPracticalLesson(input: BookLessonInput): Promise<PracticalLesson | null> {
  try {
    const res = await api.post<any>(
      '/api/v1/practical/book-lesson',
      {
        instructor: input.instructor,
        preferred_date: isoFromDisplayDate(input.date) ?? input.date,
        slot: input.time,
        city: input.city,
        topic: input.topic,
        notes: input.topic + ' · ' + input.city,
      },
      { timeoutMs: 10000 }
    );

    const payload = res?.data && typeof res.data === 'object' ? res.data : res;
    const raw = pick(payload, ['lesson', 'upcoming_lesson', 'booking']) ?? payload;
    if (!raw || typeof raw !== 'object') return null;
    if (pick(raw, ['id', 'lesson_id', 'booking_id']) === undefined && pick(raw, DAY_KEYS) === undefined) {
      return null;
    }
    return normalizeLesson(raw);
  } catch (err) {
    if (isMissingEndpointError(err)) return null;
    throw err;
  }
}

/**
 * Cancels a booked lesson. Returns `false` when the backend has no cancel endpoint
 * (or the lesson only exists locally), so callers can stay optimistic.
 */
export async function cancelPracticalLesson(lessonId: string | null): Promise<boolean> {
  if (!lessonId) return false;
  try {
    await api.delete<any>('/api/v1/practical/lessons/' + encodeURIComponent(lessonId), {
      timeoutMs: TIMEOUT_MS,
    });
    return true;
  } catch (err) {
    if (isMissingEndpointError(err)) return false;
    throw err;
  }
}
