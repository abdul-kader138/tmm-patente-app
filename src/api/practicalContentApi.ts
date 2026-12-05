import { api, isMissingEndpointError } from './client';

/* -------------------------------------------------------------------------- */
/*  Car parts                                                                */
/* -------------------------------------------------------------------------- */

export type CarPartCategory = 'exterior' | 'dashboard' | 'engine';

export interface CarPartItem {
  id: number;
  category: CarPartCategory;
  /** Italian name, read out by the text-to-speech button. */
  name: string;
  /** English / Bangla translation shown under the Italian name. */
  translation: string;
  description: string;
  audioDuration: string;
  audioUrl: string | null;
}

export interface CarPartsOverview {
  parts: CarPartItem[];
  counts: Record<CarPartCategory, number>;
  totalCount: number;
  /** True when the payload carried no parts at all. */
  pending: boolean;
}

/* -------------------------------------------------------------------------- */
/*  Driving guide                                                            */
/* -------------------------------------------------------------------------- */

export interface DrivingGuideStep {
  id: number;
  text: string;
  subtext: string | null;
  done: boolean;
}

export interface DrivingGuideManeuver {
  id: number;
  title: string;
  subtitle: string;
  italianTitle: string;
  stepNumber: number;
  totalSteps: number;
  videoDuration: string;
  audioDuration: string;
  videoUrl: string | null;
  audioUrl: string | null;
  /** Bangla narration text, when the backend ships one for text-to-speech. */
  narration: string | null;
  /** Linked video lesson, so the video pill can open the lessons player. */
  videoId: number | null;
  steps: DrivingGuideStep[];
}

export interface DrivingGuideOverview {
  guides: DrivingGuideManeuver[];
  totalCount: number;
  pending: boolean;
}

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                   */
/* -------------------------------------------------------------------------- */

function unwrapArray(res: any): any[] {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.data)) return res.data;
  if (Array.isArray(res?.items)) return res.items;
  if (Array.isArray(res?.parts)) return res.parts;
  if (Array.isArray(res?.guides)) return res.guides;
  if (Array.isArray(res?.maneuvers)) return res.maneuvers;
  return [];
}

function toInt(value: unknown, fallback = 0): number {
  const num = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(num) ? Math.max(0, Math.round(num)) : fallback;
}

function pickText(...candidates: unknown[]): string {
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  }
  return '';
}

function translationIn(raw: any, codes: string[]): string {
  const translations: any[] = Array.isArray(raw?.translations) ? raw.translations : [];
  for (const code of codes) {
    const hit = translations.find((item) => String(item?.lang_code ?? item?.lang ?? '').toLowerCase() === code);
    const body = pickText(hit?.body, hit?.text, hit?.value);
    if (body) return body;
  }
  return '';
}

/** "0:14" from "14", 14, "00:14" or nothing. */
function clockLabel(raw: unknown, fallback = ''): string {
  if (typeof raw === 'string' && /^\d{1,2}:\d{2}$/.test(raw.trim())) return raw.trim();
  const seconds = toInt(raw, 0);
  if (seconds <= 0) return fallback;
  const mins = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return String(mins) + ':' + String(rest).padStart(2, '0');
}

function asUrl(raw: unknown): string | null {
  const value = pickText(raw);
  if (!value) return null;
  if (/^https?:\/\//i.test(value) || value.startsWith('/')) return value;
  return null;
}

/**
 * GET helper that walks a list of candidate endpoints. Missing endpoints fall
 * through to the next candidate; every other failure is reported to the caller.
 */
async function getFirstAvailable(paths: string[], timeoutMs = 10000): Promise<any> {
  let lastError: unknown = null;
  for (const path of paths) {
    try {
      return await api.get<any>(path, { timeoutMs });
    } catch (error) {
      lastError = error;
      if (!isMissingEndpointError(error)) throw error;
    }
  }
  throw lastError ?? new Error('Endpoint unavailable');
}
/* -------------------------------------------------------------------------- */
/*  Car parts: normalization + fetch                                          */
/* -------------------------------------------------------------------------- */

const CATEGORY_ALIASES: Record<string, CarPartCategory> = {
  exterior: 'exterior',
  exteriors: 'exterior',
  outside: 'exterior',
  exterior_parts: 'exterior',
  esterno: 'exterior',
  esterni: 'exterior',
  carrozzeria: 'exterior',
  body: 'exterior',
  dashboard: 'dashboard',
  interior: 'dashboard',
  inside: 'dashboard',
  cockpit: 'dashboard',
  cruscotto: 'dashboard',
  interno: 'dashboard',
  interni: 'dashboard',
  engine: 'engine',
  engine_bay: 'engine',
  motore: 'engine',
  'vano motore': 'engine',
  vano_motore: 'engine',
};

function normalizeCategory(raw: any): CarPartCategory {
  const value = pickText(
    typeof raw?.category === 'string' ? raw.category : '',
    typeof raw?.category?.name === 'string' ? raw.category.name : '',
    raw?.section,
    raw?.group,
    raw?.area,
    raw?.part_group,
  ).toLowerCase();
  const key = value.replace(/[^a-z_ ]/g, '').trim();
  return CATEGORY_ALIASES[key] ?? 'exterior';
}

/** Some payloads group parts by section (exterior/dashboard/engine) instead of a flat list. */
function collectRawParts(res: any): any[] {
  const buckets: CarPartCategory[] = ['exterior', 'dashboard', 'engine'];
  const flat: any[] = [];
  let grouped = false;

  buckets.forEach((bucket) => {
    const list = res?.[bucket] ?? res?.data?.[bucket];
    if (Array.isArray(list)) {
      grouped = true;
      list.forEach((item) => flat.push({ ...item, __category: bucket }));
    }
  });

  return grouped ? flat : unwrapArray(res);
}

function normalizeCarPart(raw: any, index: number): CarPartItem {
  const category = (raw?.__category as CarPartCategory | undefined) ?? normalizeCategory(raw);
  const name = pickText(
    raw?.name_it,
    raw?.italian,
    raw?.italian_name,
    raw?.headword,
    raw?.word_it,
    raw?.term_it,
    raw?.name,
    raw?.title,
  );
  const translation = pickText(
    translationIn(raw, ['en', 'bn']),
    raw?.name_en,
    raw?.translation,
    raw?.translation_en,
    raw?.english,
    raw?.meaning_en,
    raw?.meaning,
  );

  return {
    id: toInt(raw?.id ?? raw?.part_id, index + 1),
    category,
    name: name || 'Part ' + String(index + 1),
    translation,
    description: pickText(raw?.description, raw?.explanation, raw?.body_it, raw?.note),
    audioDuration: clockLabel(
      raw?.audio_duration ?? raw?.audio_length ?? raw?.duration,
      '',
    ),
    audioUrl: asUrl(raw?.audio_url ?? raw?.audio ?? raw?.voice_url ?? raw?.pronunciation_url),
  };
}

export async function fetchCarParts(): Promise<CarPartsOverview> {
  // Dedicated endpoint first, shared dictionary as the documented fallback.
  const res = await getFirstAvailable([
    '/api/v1/practical/car-parts',
    '/api/v1/dictionary?category=parts&per_page=100',
  ]);

  const parts = collectRawParts(res).map((raw, index) => normalizeCarPart(raw, index));
  const counts: Record<CarPartCategory, number> = { exterior: 0, dashboard: 0, engine: 0 };
  parts.forEach((part) => {
    counts[part.category] += 1;
  });

  const metaTotal = toInt(res?.meta?.total ?? res?.total_count, 0);

  return {
    parts,
    counts,
    totalCount: metaTotal > 0 ? metaTotal : parts.length,
    pending: parts.length === 0,
  };
}
/* -------------------------------------------------------------------------- */
/*  Driving guide: normalization + fetch                                     */
/* -------------------------------------------------------------------------- */

function normalizeStep(raw: any, index: number): DrivingGuideStep | null {
  const text = pickText(
    raw?.text,
    raw?.label,
    raw?.instruction,
    raw?.title,
    raw?.description,
    raw?.step,
  );
  if (!text) return null;
  return {
    id: toInt(raw?.id ?? raw?.step_number ?? raw?.order, index + 1),
    text,
    subtext: pickText(raw?.subtext, raw?.hint, raw?.details, raw?.note, raw?.long_text) || null,
    done: Boolean(raw?.done ?? raw?.is_done ?? raw?.completed ?? raw?.finished),
  };
}

function collectSteps(raw: any): DrivingGuideStep[] {
  const list: any[] = Array.isArray(raw?.steps)
    ? raw.steps
    : Array.isArray(raw?.maneuver_steps)
      ? raw.maneuver_steps
      : Array.isArray(raw?.instructions)
        ? raw.instructions
        : Array.isArray(raw?.sequence)
          ? raw.sequence
          : [];

  const steps = list
    .map((item, index) => normalizeStep(item, index))
    .filter((step): step is DrivingGuideStep => step !== null);
  if (steps.length > 0) return steps;

  // Some guides ship the checklist as one newline-separated string.
  const blob = pickText(raw?.steps, raw?.instructions);
  if (!blob) return [];
  return blob
    .split(/\r?\n/)
    .map((line, index) => normalizeStep({ text: line }, index))
    .filter((step): step is DrivingGuideStep => step !== null);
}

function normalizeGuide(raw: any, index: number): DrivingGuideManeuver {
  const steps = collectSteps(raw);
  if (steps.length === 0) {
    // Video-only fallback records: use the description as a single step.
    const summary = pickText(raw?.description, raw?.excerpt, raw?.summary, raw?.body);
    if (summary) steps.push({ id: 1, text: summary, subtext: null, done: false });
  }

  const italianTitle = pickText(raw?.title_it, raw?.italian_title, raw?.subtitle_it, raw?.title_it_short);
  const title = pickText(raw?.title, raw?.name, raw?.name_en, raw?.maneuver, italianTitle);
  const subtitle = pickText(
    raw?.subtitle,
    raw?.tagline,
    italianTitle ? 'Driving guide · ' + italianTitle : '',
    'Driving guide',
  );

  const firstPending = steps.findIndex((step) => !step.done);
  const reportedStep = toInt(raw?.step_number ?? raw?.current_step, 0);
  const stepNumber = reportedStep > 0 ? reportedStep : firstPending >= 0 ? firstPending + 1 : 1;
  const reportedTotal = toInt(raw?.total_steps ?? raw?.steps_count ?? raw?.steps_total, 0);

  return {
    id: toInt(raw?.id ?? raw?.guide_id, index + 1),
    title: title || 'Driving guide ' + String(index + 1),
    subtitle,
    italianTitle: italianTitle || title,
    stepNumber,
    totalSteps: reportedTotal > 0 ? reportedTotal : steps.length,
    videoDuration: clockLabel(
      raw?.video_duration ?? raw?.video_length ?? raw?.duration_seconds ?? raw?.duration,
      '2:10',
    ),
    audioDuration: pickText(raw?.audio_duration, raw?.audio_label, 'Bangla audio'),
    videoUrl: asUrl(raw?.video_url ?? raw?.video ?? raw?.media_url),
    audioUrl: asUrl(raw?.audio_url ?? raw?.audio ?? raw?.narration_url),
    narration: pickText(raw?.bangla_text, raw?.narration_bn, raw?.audio_text_bn, raw?.tts_text) || null,
    videoId: toInt(raw?.video_id ?? raw?.lesson_id, 0) || null,
    steps,
  };
}

export async function fetchDrivingGuide(): Promise<DrivingGuideOverview> {
  // Dedicated endpoint first, the video library (guide category) as fallback.
  const res = await getFirstAvailable([
    '/api/v1/practical/guides',
    '/api/v1/videos?category=guide',
  ]);

  const guides = unwrapArray(res).map((raw, index) => normalizeGuide(raw, index));
  const metaTotal = toInt(res?.meta?.total ?? res?.total_count, 0);

  return {
    guides,
    totalCount: metaTotal > 0 ? metaTotal : guides.length,
    pending: guides.length === 0,
  };
}
